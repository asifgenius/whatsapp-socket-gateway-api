const express = require('express');

const healthRoutes = require('./healthRoutes');
const messageRoutes = require('./messageRoutes');
const authRoutes = require('./authRoutes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/messages', messageRoutes);
router.use('/auth', authRoutes);

module.exports = router;
