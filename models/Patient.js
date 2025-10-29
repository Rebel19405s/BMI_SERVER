const mongoose = require('mongoose');

const chartEntrySchema = new mongoose.Schema({
  height: { type: Number, default: 0 },
  weight: { type: Number, default: 0 },
  bmi: { type: Number, default: 0 },
  class: { type: String, default: 'No Data' },
  pulse: { type: Number, default: 0 },
  oxygen: { type: Number, default: 0 },
  systolicBP: { type: Number, default: 0 },
  diastolicBP: { type: Number, default: 0 },
  bloodSugar: { type: Number, default: 0 },
  temperature: { type: Number, default: 0 },
  lastVisited: { type: Date, default: Date.now }
}, { _id: false });

const patientSchema = new mongoose.Schema({
  name: { type: String, required: true },
  phoneNumber: { type: String, required: true },
  age: { type: Number, default: 0 },
  chart: [chartEntrySchema]
}, {
  timestamps: true
});

// Compound index for unique identification
patientSchema.index({ name: 1, phoneNumber: 1 }, { unique: true });

module.exports = mongoose.model('Patient', patientSchema);