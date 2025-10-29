const express = require('express');
const router = express.Router();
const patientController = require('../controllers/patientController');

router.post('/check-patient', patientController.checkPatient);
router.post('/patient', patientController.submitPatient);
router.get('/queue', patientController.getQueue);
router.delete('/queue/:id', patientController.removeFromQueue);
router.get('/search', patientController.searchInQueue);

module.exports = router;