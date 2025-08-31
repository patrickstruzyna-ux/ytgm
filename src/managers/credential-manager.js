const crypto = require('crypto');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');

class CredentialManager {
  constructor(logger) {
    this.logger = logger;
    this.algorithm = 'aes-256-cbc';
    this.keyLength = 32;
    this.ivLength = 16;
    this.credentialsPath = path.join(os.homedir(), '.nordvpn-credentials');
    this.keyPath = path.join(os.homedir(), '.nordvpn-key');
  }

  /**
   * Generate a secure encryption key
   * @returns {Buffer} The encryption key
   */
  generateKey() {
    return crypto.randomBytes(this.keyLength);
  }

  /**
   * Get or create the encryption key
   * @returns {Promise<Buffer>} The encryption key
   */
  async getEncryptionKey() {
    try {
      if (await fs.pathExists(this.keyPath)) {
        const keyData = await fs.readFile(this.keyPath, 'utf8');
        const key = Buffer.from(keyData.trim(), 'hex');
        
        // Validate key length
        if (key.length !== this.keyLength) {
          this.logger.warn(`Invalid key length ${key.length}, regenerating key`);
          await fs.remove(this.keyPath);
          return await this.getEncryptionKey(); // Regenerate
        }
        
        return key;
      } else {
        // Generate new key
        const key = this.generateKey();
        await fs.writeFile(this.keyPath, key.toString('hex'), { mode: 0o600 });
        this.logger.info('Generated new encryption key for credentials');
        return key;
      }
    } catch (error) {
      throw new Error(`Failed to get encryption key: ${error.message}`);
    }
  }

  /**
   * Encrypt sensitive data
   * @param {string} plaintext - The data to encrypt
   * @param {Buffer} key - The encryption key
   * @returns {string} The encrypted data as base64
   */
  encrypt(plaintext, key) {
    try {
      // Validate key length
      if (key.length !== this.keyLength) {
        throw new Error(`Invalid key length: expected ${this.keyLength}, got ${key.length}`);
      }
      
      const iv = crypto.randomBytes(this.ivLength);
      const cipher = crypto.createCipheriv(this.algorithm, key, iv);
      
      let encrypted = cipher.update(plaintext, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      
      // Combine iv and encrypted data
      const combined = Buffer.concat([iv, Buffer.from(encrypted, 'hex')]);
      return combined.toString('base64');
    } catch (error) {
      throw new Error(`Encryption failed: ${error.message}`);
    }
  }

  /**
   * Decrypt sensitive data
   * @param {string} encryptedData - The encrypted data as base64
   * @param {Buffer} key - The encryption key
   * @returns {string} The decrypted plaintext
   */
  decrypt(encryptedData, key) {
    try {
      const combined = Buffer.from(encryptedData, 'base64');
      
      // Extract iv and encrypted data
      const iv = combined.slice(0, this.ivLength);
      const encrypted = combined.slice(this.ivLength);
      
      const decipher = crypto.createDecipheriv(this.algorithm, key, iv);
      
      let decrypted = decipher.update(encrypted, null, 'utf8');
      decrypted += decipher.final('utf8');
      
      return decrypted;
    } catch (error) {
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  /**
   * Store NordVPN credentials securely
   * @param {Object} credentials - The credentials object
   * @param {string} credentials.username - NordVPN username/email
   * @param {string} credentials.password - NordVPN password
   * @param {string} [credentials.token] - Access token (optional)
   * @returns {Promise<void>}
   */
  async storeCredentials(credentials) {
    try {
      this.validateCredentials(credentials);
      
      const key = await this.getEncryptionKey();
      const credentialsData = {
        username: credentials.username,
        password: credentials.password,
        token: credentials.token || null,
        storedAt: new Date().toISOString(),
        version: '1.0'
      };

      const encryptedData = this.encrypt(JSON.stringify(credentialsData), key);
      
      await fs.writeFile(this.credentialsPath, encryptedData, { mode: 0o600 });
      this.logger.info('NordVPN credentials stored securely');
      
    } catch (error) {
      this.logger.error('Failed to store credentials:', error);
      throw error;
    }
  }

  /**
   * Retrieve stored credentials
   * @returns {Promise<Object|null>} The credentials object or null if not found
   */
  async getCredentials() {
    try {
      if (!await fs.pathExists(this.credentialsPath)) {
        return null;
      }

      const key = await this.getEncryptionKey();
      const encryptedData = await fs.readFile(this.credentialsPath, 'utf8');
      
      const decryptedData = this.decrypt(encryptedData, key);
      const credentials = JSON.parse(decryptedData);
      
      // Validate credentials structure
      if (!credentials.username || !credentials.password) {
        throw new Error('Invalid credentials format');
      }
      
      return {
        username: credentials.username,
        password: credentials.password,
        token: credentials.token,
        storedAt: credentials.storedAt
      };
      
    } catch (error) {
      this.logger.error('Failed to retrieve credentials:', error);
      return null;
    }
  }

  /**
   * Update stored credentials
   * @param {Object} updates - The credential updates
   * @returns {Promise<void>}
   */
  async updateCredentials(updates) {
    try {
      const existingCredentials = await this.getCredentials();
      if (!existingCredentials) {
        throw new Error('No existing credentials to update');
      }

      const updatedCredentials = {
        ...existingCredentials,
        ...updates,
        storedAt: new Date().toISOString()
      };

      await this.storeCredentials(updatedCredentials);
      this.logger.info('Credentials updated successfully');
      
    } catch (error) {
      this.logger.error('Failed to update credentials:', error);
      throw error;
    }
  }

  /**
   * Check if credentials are stored
   * @returns {Promise<boolean>} True if credentials exist
   */
  async hasCredentials() {
    try {
      return await fs.pathExists(this.credentialsPath);
    } catch (error) {
      return false;
    }
  }

  /**
   * Remove stored credentials
   * @returns {Promise<void>}
   */
  async removeCredentials() {
    try {
      if (await fs.pathExists(this.credentialsPath)) {
        await fs.remove(this.credentialsPath);
        this.logger.info('Credentials removed successfully');
      }
      
      if (await fs.pathExists(this.keyPath)) {
        await fs.remove(this.keyPath);
        this.logger.info('Encryption key removed successfully');
      }
      
    } catch (error) {
      this.logger.error('Failed to remove credentials:', error);
      throw error;
    }
  }

  /**
   * Validate credentials format
   * @param {Object} credentials - The credentials to validate
   */
  validateCredentials(credentials) {
    if (!credentials || typeof credentials !== 'object') {
      throw new Error('Credentials must be an object');
    }

    if (!credentials.username || typeof credentials.username !== 'string') {
      throw new Error('Username is required and must be a string');
    }

    if (!credentials.password || typeof credentials.password !== 'string') {
      throw new Error('Password is required and must be a string');
    }

    // Basic email validation for username
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(credentials.username)) {
      throw new Error('Username must be a valid email address');
    }

    // Password strength validation
    if (credentials.password.length < 6) {
      throw new Error('Password must be at least 6 characters long');
    }
  }

  /**
   * Get credential status information
   * @returns {Promise<Object>} Status information
   */
  async getCredentialStatus() {
    try {
      const hasCredentials = await this.hasCredentials();
      
      if (!hasCredentials) {
        return {
          stored: false,
          valid: false,
          message: 'No credentials stored'
        };
      }

      const credentials = await this.getCredentials();
      
      if (!credentials) {
        return {
          stored: true,
          valid: false,
          message: 'Credentials found but could not be decrypted'
        };
      }

      return {
        stored: true,
        valid: true,
        username: credentials.username,
        storedAt: credentials.storedAt,
        hasToken: !!credentials.token,
        message: 'Valid credentials found'
      };
      
    } catch (error) {
      return {
        stored: false,
        valid: false,
        error: error.message,
        message: 'Error checking credential status'
      };
    }
  }

  /**
   * Prompt user for credentials (console-based)
   * @returns {Promise<Object>} The entered credentials
   */
  async promptForCredentials() {
    const readline = require('readline');
    
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    const question = (query) => new Promise((resolve) => {
      rl.question(query, resolve);
    });

    try {
      console.log('\n🔐 NordVPN Authentication Setup');
      console.log('================================');
      
      const username = await question('Enter your NordVPN email: ');
      
      // Hide password input
      process.stdout.write('Enter your NordVPN password: ');
      process.stdin.setRawMode(true);
      
      let password = '';
      return new Promise((resolve, reject) => {
        process.stdin.on('data', (char) => {
          char = char + '';
          
          switch (char) {
            case '\n':
            case '\r':
            case '\u0004': // Ctrl+D
              process.stdin.setRawMode(false);
              process.stdout.write('\n');
              rl.close();
              
              if (password.length === 0) {
                reject(new Error('Password cannot be empty'));
                return;
              }
              
              resolve({ username: username.trim(), password });
              break;
              
            case '\u0003': // Ctrl+C
              process.stdin.setRawMode(false);
              rl.close();
              reject(new Error('Authentication cancelled by user'));
              break;
              
            default:
              if (char.charCodeAt(0) === 8) { // Backspace
                if (password.length > 0) {
                  password = password.slice(0, -1);
                  process.stdout.write('\b \b');
                }
              } else {
                password += char;
                process.stdout.write('*');
              }
              break;
          }
        });
      });
      
    } catch (error) {
      rl.close();
      throw error;
    }
  }

  /**
   * Test credential encryption/decryption
   * @returns {Promise<boolean>} True if test passes
   */
  async testEncryption() {
    try {
      const testData = 'test@example.com:testpassword123';
      const key = this.generateKey();
      
      const encrypted = this.encrypt(testData, key);
      const decrypted = this.decrypt(encrypted, key);
      
      return testData === decrypted;
    } catch (error) {
      this.logger.error('Encryption test failed:', error);
      return false;
    }
  }
}

module.exports = CredentialManager;