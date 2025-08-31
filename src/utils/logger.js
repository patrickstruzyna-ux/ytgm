const winston = require('winston');
const path = require('path');

class Logger {
  constructor(config) {
    this.config = config;
    this.logger = this.createLogger();
  }

  createLogger() {
    const logFormat = winston.format.combine(
      winston.format.timestamp({
        format: 'YYYY-MM-DD HH:mm:ss'
      }),
      winston.format.errors({ stack: true }),
      winston.format.printf(({ level, message, timestamp, stack }) => {
        return `${timestamp} [${level.toUpperCase()}]: ${stack || message}`;
      })
    );

    return winston.createLogger({
      level: this.config.logging.level,
      format: logFormat,
      transports: [
        new winston.transports.File({
          filename: this.config.logging.file,
          maxsize: this.parseSize(this.config.logging.maxSize),
          maxFiles: this.config.logging.maxFiles,
          tailable: true
        }),
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple()
          )
        })
      ]
    });
  }

  parseSize(size) {
    const match = size.match(/^(\d+)([kmg]?)$/i);
    if (!match) return 50 * 1024 * 1024; // Default 50MB

    const value = parseInt(match[1]);
    const unit = match[2].toLowerCase();

    switch (unit) {
      case 'k': return value * 1024;
      case 'm': return value * 1024 * 1024;
      case 'g': return value * 1024 * 1024 * 1024;
      default: return value;
    }
  }

  info(message, meta = {}) {
    this.logger.info(message, meta);
  }

  error(message, meta = {}) {
    this.logger.error(message, meta);
  }

  warn(message, meta = {}) {
    this.logger.warn(message, meta);
  }

  debug(message, meta = {}) {
    this.logger.debug(message, meta);
  }

  // Account creation specific logging
  accountCreationStart(index, total) {
    this.info(`Starting account creation ${index + 1}/${total}`);
  }

  accountCreationSuccess(email, vpnIP) {
    this.info(`Account created successfully: ${email} via ${vpnIP}`);
  }

  accountCreationFailure(index, reason, retryCount) {
    this.error(`Account creation failed (${index + 1}): ${reason} (Retry ${retryCount})`);
  }

  vpnRotation(oldIP, newIP, server) {
    this.info(`VPN rotated: ${oldIP} -> ${newIP} (${server})`);
  }

  phoneBypassAttempt(method) {
    this.info(`Attempting phone bypass using: ${method}`);
  }

  phoneBypassSuccess(method) {
    this.info(`Phone bypass successful using: ${method}`);
  }

  profileAging(profileId, ageInDays) {
    this.info(`Profile ${profileId} aged for ${ageInDays} days`);
  }

  csvExport(path, accountCount) {
    this.info(`CSV exported: ${accountCount} accounts to ${path}`);
  }

  sessionStart(targetCount) {
    this.info(`Creation session started - Target: ${targetCount} accounts`);
  }

  sessionComplete(successCount, failureCount) {
    this.info(`Session complete - Success: ${successCount}, Failed: ${failureCount}`);
  }

  batchProgress(current, total, percentage) {
    this.info(`Progress: ${current}/${total} accounts (${percentage.toFixed(1)}%)`);
  }
}

module.exports = Logger;