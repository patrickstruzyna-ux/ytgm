const fs = require('fs-extra');
const path = require('path');
require('dotenv').config();

class Config {
  constructor() {
    this.config = this.loadConfig();
  }

  loadConfig() {
    const defaultConfig = {
      // Account Creation Settings
      targetAccountCount: parseInt(process.env.TARGET_ACCOUNT_COUNT) || 2000,
      batchSize: parseInt(process.env.BATCH_SIZE) || 20,
      delayBetweenAccounts: parseInt(process.env.DELAY_BETWEEN_ACCOUNTS) || 180000, // 3 minutes
      maxRetries: parseInt(process.env.MAX_RETRIES) || 5,
      profileAgingDays: parseInt(process.env.PROFILE_AGING_DAYS) || 10,

      // Browser Settings
      browser: {
        headless: process.env.BROWSER_HEADLESS === 'true',
        profilePath: process.env.BROWSER_PROFILE_PATH || './profiles/',
        maxConcurrentProfiles: parseInt(process.env.MAX_CONCURRENT_PROFILES) || 100,
        userAgents: [
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Safari/537.36',
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/117.0.0.0 Safari/537.36',
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/119.0',
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Safari/537.36',
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Safari/537.36'
        ]
      },

      // Anti-Detection Settings
      antiDetection: {
        randomizeFingerprints: process.env.RANDOMIZE_FINGERPRINTS === 'true',
        simulateHumanBehavior: process.env.SIMULATE_HUMAN_BEHAVIOR === 'true',
        trustBuildingActivities: parseInt(process.env.TRUST_BUILDING_ACTIVITIES) || 50,
        timingVariation: 0.5, // 50% variation in timing
        minTypingDelay: 50,
        maxTypingDelay: 200,
        minActionDelay: 1000,
        maxActionDelay: 3000
      },

      // Phone Bypass Strategy
      phoneBypass: {
        entryPoints: [
          'https://accounts.google.com/signup',
          'https://www.youtube.com/create_channel',
          'https://drive.google.com',
          'https://photos.google.com'
        ],
        trustBuilding: {
          searchQueries: 50,
          videoWatches: 10,
          mapSearches: 5,
          newsReads: 8,
          agingPeriod: 604800000 // 7 days in milliseconds
        },
        alternativeFlows: [
          'youtube_channel_creation',
          'google_drive_access',
          'google_photos_album',
          'chrome_sync_activation'
        ]
      },

      // Output Settings
      output: {
        csvPath: process.env.CSV_OUTPUT_PATH || './accounts.csv',
        format: process.env.CSV_FORMAT || 'email,password',
        backupEnabled: process.env.BACKUP_ENABLED === 'true',
        encryptOutput: process.env.ENCRYPT_OUTPUT === 'true'
      },

      // External Services
      services: {
        captchaApiKey: process.env.CAPTCHA_SERVICE_API_KEY || '',
        smsApiKey: process.env.SMS_SERVICE_API_KEY || ''
      },

      // Logging
      logging: {
        level: process.env.LOG_LEVEL || 'info',
        file: process.env.LOG_FILE || './logs/gmail-creator.log',
        maxSize: '50m',
        maxFiles: 5
      },

      // Paths
      paths: {
        profiles: path.resolve('./profiles'),
        temp: path.resolve('./temp'),
        logs: path.resolve('./logs'),
        output: path.resolve('./accounts.csv')
      }
    };

    return defaultConfig;
  }

  get(key) {
    return this.getNestedValue(this.config, key);
  }

  set(key, value) {
    this.setNestedValue(this.config, key, value);
  }

  getNestedValue(obj, key) {
    return key.split('.').reduce((o, k) => (o || {})[k], obj);
  }

  setNestedValue(obj, key, value) {
    const keys = key.split('.');
    const lastKey = keys.pop();
    const target = keys.reduce((o, k) => o[k] = o[k] || {}, obj);
    target[lastKey] = value;
  }

  async ensureDirectories() {
    const dirs = Object.values(this.config.paths);
    for (const dir of dirs) {
      await fs.ensureDir(dir);
    }
  }

  validate() {
    const errors = [];

    if (this.config.targetAccountCount < 2000) {
      errors.push('Target account count must be at least 2000');
    }

    if (!this.config.output.csvPath) {
      errors.push('CSV output path is required');
    }

    if (this.config.delayBetweenAccounts < 30000) {
      errors.push('Delay between accounts should be at least 30 seconds for safety');
    }

    // Remove VPN validation since VPN is no longer used
    
    return {
      isValid: errors.length === 0,
      errors
    };
  }

  toJSON() {
    return JSON.stringify(this.config, null, 2);
  }

}

module.exports = Config;