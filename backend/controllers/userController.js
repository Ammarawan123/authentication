
import ErrorHandler from "../middlewares/error.js";
import { CatchAsyncError } from "../middlewares/catchAsyncError.js";
import {
  createUser,
  findUserByEmail,
  findUserByPhone,
  findUserById,
  comparePassword,
  generateVerificationCode,
  saveVerificationCode,
  findUnverifiedUsers,
  deleteOtherUnverifiedUsers,
  verifyUser,
  generateToken,
  generateResetPasswordToken,
  saveResetPasswordToken,
  findUserByResetToken,
  updatePassword,
} from "../models/useModel.js";

import { sendEmail } from "../utils/sendEmail.js";
import twilio from "twilio";
import crypto from "crypto";

// Twilio client
const client = twilio(
  process.env.TWILIO_SID,
  process.env.TWILIO_AUTH_TOKEN
);

// ============================================
// HELPER FUNCTIONS
// ============================================

const validatePhoneNumber = (phone) => {
  return /^\+923\d{9}$/.test(phone);
};

const validatePassword = (password) => {
  return (
    typeof password === "string" &&
    password.length >= 8 &&
    password.length <= 32
  );
};

const sendAuthToken = (user, statusCode, message, res) => {
  const token = generateToken(user.id);

  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
  };

  res
    .status(statusCode)
    .cookie("token", token, cookieOptions)
    .json({
      success: true,
      message,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        account_verified: user.account_verified,
      },
    });
};

// ============================================
// EMAIL TEMPLATE
// ============================================

function generateEmailTemplate(verificationCode) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px; background-color: #f9f9f9;">

      <h2 style="color: #4CAF50; text-align: center;">
        Verification Code
      </h2>

      <p>Dear User,</p>

      <p>Your verification code is:</p>

      <div style="text-align: center; margin: 20px 0;">
        <span style="font-size: 24px; font-weight: bold; color: #4CAF50;">
          ${verificationCode}
        </span>
      </div>

      <p>
        Please use this code to verify your account.
        The code will expire in 10 minutes.
      </p>

      <p>If you did not request this, please ignore this email.</p>

      <footer style="margin-top: 20px; text-align: center;">
        Thank you,<br />
        Your Company Team
      </footer>

    </div>
  `;
}

// ============================================
// SEND VERIFICATION CODE
// ============================================

async function sendVerificationCode(
  verificationMethod,
  verificationCode,
  name,
  email,
  phone,
  res
) {
  if (verificationMethod === "email") {
    await sendEmail({
      email,
      subject: "Your Verification Code",
      message: generateEmailTemplate(verificationCode),
    });

    return res.status(200).json({
      success: true,
      message: `Verification email successfully sent to ${name}`,
    });
  }

  if (verificationMethod === "phone") {
    const codeWithSpaces = verificationCode
      .toString()
      .split("")
      .join(" ");

    await client.calls.create({
      twiml: `
        <Response>
          <Say>
            Your verification code is ${codeWithSpaces}.
            Your verification code is ${codeWithSpaces}.
          </Say>
        </Response>
      `,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: phone,
    });

    return res.status(200).json({
      success: true,
      message: "OTP sent successfully.",
    });
  }

  throw new Error("Invalid verification method.");
}

// ============================================
// REGISTER
// ============================================

export const register = CatchAsyncError(async (req, res, next) => {
  const { name, email, phone, password, verificationMethod } = req.body;

  // Validate required fields
  if (!name || !email || !phone || !password || !verificationMethod) {
    return next(new ErrorHandler("All fields are required.", 400));
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return next(new ErrorHandler("Invalid email address.", 400));
  }

  if (!validatePhoneNumber(phone)) {
    return next(new ErrorHandler("Invalid phone number.", 400));
  }

  if (!validatePassword(password)) {
    return next(
      new ErrorHandler(
        "Password must contain between 8 and 32 characters.",
        400
      )
    );
  }

  if (!["email", "phone"].includes(verificationMethod)) {
    return next(new ErrorHandler("Invalid verification method.", 400));
  }

  // Check existing email
  const existingEmailUser = await findUserByEmail(normalizedEmail, true);

  if (existingEmailUser?.account_verified) {
    return next(
      new ErrorHandler("Email is already registered.", 400)
    );
  }

  // Check existing phone
  const existingPhoneUser = await findUserByPhone(phone);

  if (
    existingPhoneUser &&
    existingPhoneUser.id !== existingEmailUser?.id
  ) {
    return next(
      new ErrorHandler("Phone number is already registered.", 400)
    );
  }

  // Find pending registration attempts
  const pendingUsers = await findUnverifiedUsers(
    normalizedEmail,
    phone
  );

  if (pendingUsers.length > 3) {
    return next(
      new ErrorHandler(
        "Maximum registration attempts exceeded. Please try again later.",
        429
      )
    );
  }

  // Reuse existing unverified account or create a new account
  const user = existingEmailUser || await createUser({
    name,
    email: normalizedEmail,
    phone,
    password,
  });

  // Generate and save OTP
  const verificationCode = generateVerificationCode();

  await saveVerificationCode(user.id, verificationCode);

  // Send OTP
  await sendVerificationCode(
    verificationMethod,
    verificationCode,
    name,
    normalizedEmail,
    phone,
    res
  );
});

// ============================================
// VERIFY OTP
// ============================================

export const verifyOTP = CatchAsyncError(async (req, res, next) => {
  const { email, otp, phone } = req.body;

  if (!otp || (!email && !phone)) {
    return next(
      new ErrorHandler("Email or phone and OTP are required.", 400)
    );
  }

  if (phone && !validatePhoneNumber(phone)) {
    return next(new ErrorHandler("Invalid phone number.", 400));
  }

  if (!/^\d{5}$/.test(String(otp))) {
    return next(new ErrorHandler("Invalid OTP format.", 400));
  }

  const normalizedEmail = email
    ? email.trim().toLowerCase()
    : null;

  const userEntries = await findUnverifiedUsers(
    normalizedEmail,
    phone || null
  );

  // Match the supplied identifiers
  const user = userEntries.find((entry) => {
    const emailMatches = !normalizedEmail ||
      entry.email === normalizedEmail;

    const phoneMatches = !phone ||
      entry.phone === phone;

    return emailMatches && phoneMatches;
  });

  if (!user) {
    return next(new ErrorHandler("User not found.", 404));
  }

  // Check OTP
  if (Number(user.verification_code) !== Number(otp)) {
    return next(new ErrorHandler("Invalid OTP.", 400));
  }

  // Check OTP expiration
  const currentTime = Date.now();

  const expiryTime = new Date(
    user.verification_code_expire
  ).getTime();

  if (!expiryTime || currentTime > expiryTime) {
    return next(new ErrorHandler("OTP has expired.", 400));
  }

  // Delete other pending registrations
  await deleteOtherUnverifiedUsers(
    user.id,
    user.email,
    user.phone
  );

  // Verify account
  const verifiedUser = await verifyUser(user.id);

  if (!verifiedUser) {
    return next(new ErrorHandler("Account verification failed.", 500));
  }

  sendAuthToken(
    verifiedUser,
    200,
    "Account verified successfully.",
    res
  );
});

// ============================================
// LOGIN
// ============================================

export const login = CatchAsyncError(async (req, res, next) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return next(
      new ErrorHandler("Email and password are required.", 400)
    );
  }

  const normalizedEmail = email.trim().toLowerCase();

  // Fetch user including password hash
  const user = await findUserByEmail(normalizedEmail, true);

  if (!user || !user.account_verified) {
    return next(
      new ErrorHandler("Invalid email or password.", 401)
    );
  }

  // Compare password
  const isPasswordMatched = await comparePassword(
    password,
    user.password
  );

  if (!isPasswordMatched) {
    return next(
      new ErrorHandler("Invalid email or password.", 401)
    );
  }

  sendAuthToken(
    user,
    200,
    "User logged in successfully.",
    res
  );
});

// ============================================
// LOGOUT
// ============================================

export const logout = CatchAsyncError(async (req, res, next) => {
  res
    .status(200)
    .clearCookie("token", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    })
    .json({
      success: true,
      message: "Logged out successfully.",
    });
});

// ============================================
// GET CURRENT USER
// ============================================

export const getUser = CatchAsyncError(async (req, res, next) => {
  // req.user should be populated by authentication middleware
  const userId = req.user?.id;

  if (!userId) {
    return next(new ErrorHandler("Unauthorized.", 401));
  }

  const user = await findUserById(userId);

  if (!user) {
    return next(new ErrorHandler("User not found.", 404));
  }

  res.status(200).json({
    success: true,
    user,
  });
});

// ============================================
// FORGOT PASSWORD
// ============================================

export const forgotPassword = CatchAsyncError(async (req, res, next) => {
  const { email } = req.body;

  if (!email) {
    return next(new ErrorHandler("Email is required.", 400));
  }

  const normalizedEmail = email.trim().toLowerCase();

  const user = await findUserByEmail(normalizedEmail);

  if (!user || !user.account_verified) {
    return next(new ErrorHandler("User not found.", 404));
  }

  // Generate reset token
  const { resetToken, hashedToken } = generateResetPasswordToken();

  await saveResetPasswordToken(user.id, hashedToken);

  const resetPasswordUrl =
    `${process.env.FRONTEND_URL}/password/reset/${resetToken}`;

  const message = `
    Your password reset link is:

    ${resetPasswordUrl}

    This link will expire in 15 minutes.

    If you did not request this email, please ignore it.
  `;

  try {
    await sendEmail({
      email: user.email,
      subject: "Password Reset Request",
      message,
    });

    return res.status(200).json({
      success: true,
      message: `Password reset email sent to ${user.email}.`,
    });
  } catch (error) {
    // Remove reset token if email delivery fails
    await poolCleanupResetToken(user.id);

    throw error;
  }
});

// ============================================
// RESET PASSWORD
// ============================================

export const resetPassword = CatchAsyncError(async (req, res, next) => {
  const { token } = req.params;

  const { password, confirmPassword } = req.body;

  if (!password || !confirmPassword) {
    return next(
      new ErrorHandler("Password and confirm password are required.", 400)
    );
  }

  if (!validatePassword(password)) {
    return next(
      new ErrorHandler(
        "Password must contain between 8 and 32 characters.",
        400
      )
    );
  }

  if (password !== confirmPassword) {
    return next(
      new ErrorHandler(
        "Password and confirm password do not match.",
        400
      )
    );
  }

  if (!token) {
    return next(new ErrorHandler("Reset token is required.", 400));
  }

  // Hash incoming token
  const hashedToken = crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");

  // Find user with valid, unexpired token
  const user = await findUserByResetToken(hashedToken);

  if (!user) {
    return next(
      new ErrorHandler(
        "Reset password token is invalid or expired.",
        400
      )
    );
  }

  // Update password and clear reset token
  const updatedUser = await updatePassword(
    user.id,
    password
  );

  if (!updatedUser) {
    return next(new ErrorHandler("Password update failed.", 500));
  }

  sendAuthToken(
    updatedUser,
    200,
    "Password reset successfully.",
    res
  );
});

// ============================================
// CLEANUP HELPER
// ============================================

async function poolCleanupResetToken(userId) {
  const { pool } = await import("../config/dbconnection.js");

  await pool.query(
    `UPDATE users
     SET reset_password_token = NULL,
         reset_password_expire = NULL
     WHERE id = $1`,
    [userId]
  );
}
