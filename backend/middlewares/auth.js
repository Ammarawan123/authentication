import { CatchAsyncError } from "./catchAsyncError.js";
import ErrorHandler from "./error.js";
import jwt from "jsonwebtoken";
import { findUserById } from "../models/useModel.js";

export const isAuthenticated = CatchAsyncError(async (req, res, next) => {
  const { token } = req.cookies;
  if (!token) {
    return next(new ErrorHandler("User is not authenticated.", 400));
  }
  const decoded = jwt.verify(token, process.env.JWT_SECRET_KEY);

  const user = await findUserById(decoded.id);
  if (!user) {
    return next(new ErrorHandler("User not found.", 404));
  }

  req.user = user;

  next();
});