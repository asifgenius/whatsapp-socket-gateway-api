import type { Request, Response } from "express";
import type { SendMessageResponseData } from "./types";

const whatsappService = require("../services/whatsappService");

exports.sendMessage = async (req: Request, res: Response) => {
  const data: SendMessageResponseData = await whatsappService.sendMessage(
    req.body,
  );

  res.status(200).json({
    success: true,
    message: "Message sent successfully.",
    data,
  });
};
