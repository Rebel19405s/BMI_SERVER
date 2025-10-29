const Patient = require('../models/Patient');

// In-memory queue
let patientQueue = [];
module.exports.patientQueue = patientQueue;
// Calculate BMI and Class
function calculateBMIAndClass(weight, height) {
  if (!weight || !height) {
    return { bmi: 0, class: 'No Data' };
  }

  const bmi = (weight * 10000) / (height * height);
  let classification = '';

  if (bmi < 18.5) {
    classification = 'Underweight';
  } else if (bmi >= 18.5 && bmi < 25) {
    classification = 'Healthy';
  } else if (bmi >= 25 && bmi < 30) {
    classification = 'Overweight';
  } else {
    classification = 'Obese';
  }

  return { bmi: parseFloat(bmi.toFixed(2)), class: classification };
}

// Return the whole patient document (including full chart array)
exports.checkPatient = async (req, res) => {
  const { name, phoneNumber } = req.body;

  try {
    const patient = await Patient.findOne({
      name: name,
      phoneNumber: phoneNumber
    }).lean();

    if (patient) {
      // Ensure chart has newest entry first (if needed)
      if (Array.isArray(patient.chart)) {
        // assume chart[0] is latest; if not, you can sort here by lastVisited desc
      } else {
        patient.chart = [];
      }

      res.json({
        exists: true,
        patient // full patient object with chart array
      });
    } else {
      res.json({ exists: false });
    }
  } catch (error) {
    console.error('Error checking patient:', error);
    res.status(500).json({ error: 'Database error' });
  }
};

// Submit patient to in-memory queue.
// Expectation: client fetched full patient when checking; client will send an object containing
// the full chart array (with new entry at front). Here we accept the full patient object (or a minimal one).
exports.submitPatient = (req, res) => {
  try {
    // The client should send a patient-like object:
    // { id?, name, phoneNumber, age, chart: [ ...entries... ], isNew }
    const incoming = req.body || {};

    // validate minimal fields
    const name = incoming.name || 'Unknown';
    const phoneNumber = incoming.phoneNumber || '';
    const age = Number(incoming.age) || 0;
    const chart = Array.isArray(incoming.chart) ? incoming.chart : [];

    // Create or normalize queue entry
    const queueEntry = {
      id: incoming.id || Date.now(),
      name,
      phoneNumber,
      age,
      chart,
      isNew: incoming.isNew === true || incoming.isNew === 'true'
    };

    // Push to in-memory queue (at end). Your desktop rendering expects chart[0] to be latest.
    patientQueue.push(queueEntry);
    if (global.io) global.io.emit('queueUpdate', patientQueue);
    res.json({ success: true, message: 'Patient data added to queue' });

  } catch (err) {
    console.error('Error in submitPatient:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getQueue = (req, res) => {
  res.json(patientQueue);
};

// When removing from queue (desktop discard), update DB (insert/update) then remove from in-memory queue
exports.removeFromQueue = async (req, res) => {
  const idRaw = req.params.id;
  // id may be string or number depending on how client generated it
  const id = isNaN(Number(idRaw)) ? idRaw : Number(idRaw);

  const index = patientQueue.findIndex(p => p.id === id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: 'Patient not found in queue' });
  }

  const patient = patientQueue[index];

  // Validate chart array exists
  const chartEntry = Array.isArray(patient.chart) && patient.chart.length > 0 ? patient.chart[0] : null;

  try {
    // If there is meaningful data (class !== 'No Data') or even if you want to save regardless, upsert to DB
    if (chartEntry) {
      // Upsert: replace patient's chart with the queued chart (which already contains previous visits + new one at top)
      await Patient.findOneAndUpdate(
        { name: patient.name, phoneNumber: patient.phoneNumber },
        {
          $set: {
            age: patient.age || 0,
            chart: patient.chart || []
          }
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      console.log(`Saved/Updated patient in DB: ${patient.name}`);
    } else {
      console.log(`No chart entry to save for patient: ${patient.name}`);
    }
  } catch (err) {
    console.error('Error saving to database during removal:', err);
    // Even if DB update fails, proceed to remove from queue so desktop remains responsive.
    // You could choose to abort removal on DB failure depending on your workflow.
  }

  // Remove from in-memory queue
  patientQueue.splice(index, 1);
  if (global.io) global.io.emit('queueUpdate', patientQueue);
  res.json({ success: true, queue: patientQueue });
};

exports.searchInQueue = (req, res) => {
  const q = (req.query.name || '').toLowerCase();
  if (!q) return res.json([]);
  const results = patientQueue.filter(p => (p.name || '').toLowerCase().includes(q));
  res.json(results);
};
