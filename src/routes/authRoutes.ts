const express = require('express');

const authController = require('../controllers/authController');

const router = express.Router();

router.post('/login', authController.login);
router.get('/status', authController.getStatus);
router.get('/qr', authController.getQr);

module.exports = router;
