const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const { exec } = require('child_process');

const app = express();
const PORT = 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static('public'));

// MongoDB Connection
mongoose.connect('mongodb://localhost:27017/patientInfoDB', {
  useNewUrlParser: true,
  useUnifiedTopology: true
}).then(() => {
  console.log('MongoDB Connected');
}).catch(err => {
  console.log('MongoDB Connection Error:', err);
});

// Patient Schema
const patientSchema = new mongoose.Schema({
  name: String,
  phoneNumber: String,
  age: Number,
  weight: Number,
  height: Number,
  pulse: Number,
  oxygen: Number,
  systolicBP: Number,
  diastolicBP: Number,
  bloodSugar: Number,
  bmi: Number,
  class: String,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const Patient = mongoose.model('Patient', patientSchema);

// In-memory queue
let patientQueue = [];

// Calculate BMI and Class
function calculateBMIAndClass(weight, height) {
  if (weight === 0 || height === 0) {
    return { bmi: 0, class: 'No Data' };
  }

  const bmi = (weight*10000) / (height * height);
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

// Routes

// Mobile form page
app.get('/', (req, res) => {
  res.render('mobile');
});

// Desktop view page
app.get('/desktop', (req, res) => {
  res.render('desktop');
});

// Check if patient exists in database
app.post('/api/check-patient', async (req, res) => {
  const { name, phoneNumber } = req.body;

  try {
    const patient = await Patient.findOne({
      name: name,
      phoneNumber: phoneNumber
    });

    if (patient) {
      res.json({
        exists: true,
        patient: {
          name: patient.name,
          phoneNumber: patient.phoneNumber,
          age: patient.age,
          weight: patient.weight,
          height: patient.height,
          pulse: patient.pulse,
          oxygen: patient.oxygen,
          systolicBP: patient.systolicBP,
          diastolicBP: patient.diastolicBP,
          bloodSugar: patient.bloodSugar
        }
      });
    } else {
      res.json({ exists: false });
    }
  } catch (error) {
    console.error('Error checking patient:', error);
    res.status(500).json({ error: 'Database error' });
  }
});

// Submit patient data
app.post('/api/patient', (req, res) => {
  const {
    name = '',
    phoneNumber = '',
    age = 0,
    weight = 0,
    height = 0,
    pulse = 0,
    oxygen = 0,
    systolicBP = 0,
    diastolicBP = 0,
    bloodSugar = 0,
    isNew = true
  } = req.body;

  const { bmi, class: classification } = calculateBMIAndClass(
    parseFloat(weight) || 0,
    parseFloat(height) || 0
  );

  const patientData = {
    id: Date.now(),
    name: name || 'Unknown',
    phoneNumber: phoneNumber || '',
    age: parseFloat(age) || 0,
    weight: parseFloat(weight) || 0,
    height: parseFloat(height) || 0,
    pulse: parseFloat(pulse) || 0,
    oxygen: parseFloat(oxygen) || 0,
    systolicBP: parseFloat(systolicBP) || 0,
    diastolicBP: parseFloat(diastolicBP) || 0,
    bloodSugar: parseFloat(bloodSugar) || 0,
    bmi,
    class: classification,
    isNew: isNew
  };

  patientQueue.push(patientData);
  res.json({ success: true, message: 'Patient data added to queue' });
});

// Get queue data
app.get('/api/queue', (req, res) => {
  res.json(patientQueue);
});

// Remove patient from queue and save to DB
app.delete('/api/queue/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  const index = patientQueue.findIndex(p => p.id === id);

  if (index !== -1) {
    const patient = patientQueue[index];

    // Save to database if class is not 'No Data'
    if (patient.class !== 'No Data') {
      try {
        if (patient.isNew) {
          // Insert new patient into database
          await Patient.create({
            name: patient.name,
            phoneNumber: patient.phoneNumber,
            age: patient.age,
            weight: patient.weight,
            height: patient.height,
            pulse: patient.pulse,
            oxygen: patient.oxygen,
            systolicBP: patient.systolicBP,
            diastolicBP: patient.diastolicBP,
            bloodSugar: patient.bloodSugar,
            bmi: patient.bmi,
            class: patient.class,
            updatedAt: new Date()
          });
          console.log('New patient inserted:', patient.name);
        } else {
          // Check if existing patient data has changed
          const existingPatient = await Patient.findOne({
            name: patient.name,
            phoneNumber: patient.phoneNumber
          });

          if (existingPatient) {
            const hasChanged =
              existingPatient.age !== patient.age ||
              existingPatient.weight !== patient.weight ||
              existingPatient.height !== patient.height;

            if (hasChanged) {
              await Patient.updateOne(
                { name: patient.name, phoneNumber: patient.phoneNumber },
                {
                  $set: {
                    age: patient.age,
                    weight: patient.weight,
                    height: patient.height,
                    pulse: patient.pulse,
                    oxygen: patient.oxygen,
                    systolicBP: patient.systolicBP,
                    diastolicBP: patient.diastolicBP,
                    bloodSugar: patient.bloodSugar,
                    bmi: patient.bmi,
                    class: patient.class,
                    updatedAt: new Date()
                  }
                }
              );
              console.log('Patient updated:', patient.name);
            } else {
              console.log('No changes detected for:', patient.name);
            }
          }
        }
      } catch (err) {
        console.error('Error saving to database:', err);
      }
    }

    patientQueue.splice(index, 1);
    res.json({ success: true, queue: patientQueue });
  } else {
    res.status(404).json({ success: false, message: 'Patient not found' });
  }
});

// Search in queue
app.get('/api/search', (req, res) => {
  const query = req.query.name.toLowerCase();
  const results = patientQueue.filter(p =>
    p.name.toLowerCase().includes(query)
  );
  res.json(results);
});

// Helper function to get local IP address
function getLocalIPAddress() {
  const os = require('os');
  const interfaces = os.networkInterfaces();

  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

// Start server and open desktop view
app.listen(PORT, () => {
  const localIP = getLocalIPAddress();

  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Share this address with mobile devices: http://${localIP}:${PORT}`);
  console.log(`Local IP Address: ${localIP}`);

  // Open desktop view automatically (fullscreen app mode)
  const url = `http://localhost:${PORT}/desktop`;
  let command;
  const width = 900;
  const height = 1600*0.15 - 10; // reduce height by 15px

  if (process.platform === 'win32') {
    command = `start chrome --app=${url} --window-size=${width},${height} || start msedge --app=${url} --window-size=${width},${height}`;
  } else if (process.platform === 'darwin') {
    command = `open -a "Google Chrome" --args --app=${url} --window-size=${width},${height}`;
  } else {
    command = `google-chrome --app=${url} --window-size=${width},${height} || chromium --app=${url} --window-size=${width},${height}`;
  }


  exec(command, (error) => {
    if (error) {
      console.log('Could not open browser automatically. Please open manually:', url);
    }
  });
});
