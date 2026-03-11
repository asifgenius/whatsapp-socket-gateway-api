const express = require('express');

const messageController = require('../controllers/messageController');
const validate = require('../middleware/validate');
const { sendMessageSchema } = require('../validators/messageValidator');

const router = express.Router();

router.post('/', validate(sendMessageSchema), messageController.sendMessage);

module.exports = router;
