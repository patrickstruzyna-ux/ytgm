const csvWriter = require('csv-writer');
const fs = require('fs-extra');
const path = require('path');

class CSVExporter {
  constructor(config, logger) {
    this.config = config;
    this.logger = logger;
    this.csvFilePath = config.output.csvPath;
    this.backupEnabled = config.output.backupEnabled;
    this.isInitialized = false;
  }

  async initialize() {
    // Ensure output directory exists
    const outputDir = path.dirname(this.csvFilePath);
    await fs.ensureDir(outputDir);

    // Initialize CSV file with headers
    await this.initializeCSVFile();
    
    this.isInitialized = true;
    this.logger.info(`CSV Exporter initialized. Output: ${this.csvFilePath}`);
  }

  async initializeCSVFile() {
    // Check if file already exists
    const fileExists = await fs.pathExists(this.csvFilePath);
    
    if (!fileExists) {
      // Create new CSV file with headers
      const headers = 'email,password\n';
      await fs.writeFile(this.csvFilePath, headers, 'utf8');
      this.logger.info(`Created new CSV file: ${this.csvFilePath}`);
    } else {
      // Validate existing file format
      const isValid = await this.validateCSVFormat();
      if (!isValid) {
        // Backup existing file and create new one
        await this.backupExistingFile();
        const headers = 'email,password\n';
        await fs.writeFile(this.csvFilePath, headers, 'utf8');
        this.logger.warn(`Invalid CSV format detected. Created new file after backup.`);
      }
    }
  }

  async validateCSVFormat() {
    try {
      const content = await fs.readFile(this.csvFilePath, 'utf8');
      const lines = content.trim().split('\n');
      
      if (lines.length === 0) {
        return false;
      }
      
      // Check header format
      const expectedHeader = 'email,password';
      const actualHeader = lines[0].trim();
      
      return actualHeader === expectedHeader;
      
    } catch (error) {
      this.logger.error('CSV validation error:', error);
      return false;
    }
  }

  async backupExistingFile() {
    if (this.backupEnabled) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = this.csvFilePath.replace('.csv', `_backup_${timestamp}.csv`);
      
      try {
        await fs.copy(this.csvFilePath, backupPath);
        this.logger.info(`Backup created: ${backupPath}`);
      } catch (error) {
        this.logger.error('Failed to create backup:', error);
      }
    }
  }

  async appendAccount(account) {
    if (!this.isInitialized) {
      await this.initialize();
    }

    try {
      // Format account data for CSV
      const csvLine = this.formatAccountForCSV(account);
      
      // Append to CSV file
      await fs.appendFile(this.csvFilePath, csvLine + '\n', 'utf8');
      
      this.logger.debug(`Account appended to CSV: ${account.email}`);
      
    } catch (error) {
      this.logger.error('Failed to append account to CSV:', error);
      throw error;
    }
  }

  async exportAccounts(accounts, outputPath = null) {
    const filePath = outputPath || this.csvFilePath;
    
    try {
      // Ensure output directory exists
      const outputDir = path.dirname(filePath);
      await fs.ensureDir(outputDir);

      // Create CSV content
      let csvContent = 'email,password\n';
      
      for (const account of accounts) {
        csvContent += this.formatAccountForCSV(account) + '\n';
      }

      // Write to file
      await fs.writeFile(filePath, csvContent, 'utf8');
      
      this.logger.csvExport(filePath, accounts.length);
      
      // Create backup if enabled
      if (this.backupEnabled && filePath === this.csvFilePath) {
        await this.createBackup(filePath);
      }
      
      return filePath;
      
    } catch (error) {
      this.logger.error('CSV export failed:', error);
      throw error;
    }
  }

  formatAccountForCSV(account) {
    // Ensure all fields are properly escaped for CSV
    const email = this.escapeCSVField(account.email);
    const password = this.escapeCSVField(account.password);
    
    return `${email},${password}`;
  }

  escapeCSVField(field) {
    if (typeof field !== 'string') {
      field = String(field);
    }
    
    // Escape quotes and wrap in quotes if necessary
    if (field.includes(',') || field.includes('"') || field.includes('\n')) {
      return `"${field.replace(/"/g, '""')}"`;
    }
    
    return field;
  }

  async createBackup(filePath) {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = filePath.replace('.csv', `_${timestamp}.csv`);
      
      await fs.copy(filePath, backupPath);
      this.logger.info(`Backup created: ${backupPath}`);
      
      return backupPath;
      
    } catch (error) {
      this.logger.error('Backup creation failed:', error);
    }
  }

  async loadAccountsFromCSV(filePath = null) {
    const csvPath = filePath || this.csvFilePath;
    
    try {
      const content = await fs.readFile(csvPath, 'utf8');
      const lines = content.trim().split('\n');
      
      // Skip header
      const dataLines = lines.slice(1);
      
      const accounts = [];
      
      for (let i = 0; i < dataLines.length; i++) {
        const line = dataLines[i].trim();
        if (line) {
          const account = this.parseCSVLine(line, i + 2); // +2 for header and 0-based index
          if (account) {
            accounts.push(account);
          }
        }
      }
      
      this.logger.info(`Loaded ${accounts.length} accounts from CSV`);
      return accounts;
      
    } catch (error) {
      this.logger.error(`Failed to load accounts from CSV: ${error.message}`);
      throw error;
    }
  }

  parseCSVLine(line, lineNumber) {
    try {
      const fields = this.parseCSVFields(line);
      
      if (fields.length !== 2) {
        this.logger.warn(`Invalid CSV line ${lineNumber}: Expected 2 fields, got ${fields.length}`);
        return null;
      }
      
      return {
        email: fields[0],
        password: fields[1]
      };
      
    } catch (error) {
      this.logger.warn(`Error parsing CSV line ${lineNumber}: ${error.message}`);
      return null;
    }
  }

  parseCSVFields(line) {
    const fields = [];
    let currentField = '';
    let inQuotes = false;
    let i = 0;
    
    while (i < line.length) {
      const char = line[i];
      
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          // Escaped quote
          currentField += '"';
          i += 2;
        } else {
          // Toggle quote state
          inQuotes = !inQuotes;
          i++;
        }
      } else if (char === ',' && !inQuotes) {
        // Field separator
        fields.push(currentField);
        currentField = '';
        i++;
      } else {
        currentField += char;
        i++;
      }
    }
    
    // Add the last field
    fields.push(currentField);
    
    return fields;
  }

  async validateAccountsInCSV(filePath = null) {
    try {
      const accounts = await this.loadAccountsFromCSV(filePath);
      const validationResults = {
        totalAccounts: accounts.length,
        validAccounts: 0,
        invalidAccounts: 0,
        errors: []
      };
      
      for (let i = 0; i < accounts.length; i++) {
        const account = accounts[i];
        const validation = this.validateAccount(account);
        
        if (validation.isValid) {
          validationResults.validAccounts++;
        } else {
          validationResults.invalidAccounts++;
          validationResults.errors.push({
            line: i + 2, // +2 for header and 0-based index
            account: account.email,
            errors: validation.errors
          });
        }
      }
      
      this.logger.info(`CSV Validation: ${validationResults.validAccounts} valid, ${validationResults.invalidAccounts} invalid`);
      
      return validationResults;
      
    } catch (error) {
      this.logger.error('CSV validation failed:', error);
      throw error;
    }
  }

  validateAccount(account) {
    const errors = [];
    
    // Email validation
    if (!account.email || !this.isValidEmail(account.email)) {
      errors.push('Invalid email format');
    }
    
    // Password validation
    if (!account.password || account.password.length < 8) {
      errors.push('Invalid password (too short)');
    }
    
    return {
      isValid: errors.length === 0,
      errors
    };
  }

  isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email) && email.includes('@gmail.com');
  }

  async getCSVStats(filePath = null) {
    try {
      const csvPath = filePath || this.csvFilePath;
      
      if (!await fs.pathExists(csvPath)) {
        return {
          exists: false,
          totalAccounts: 0,
          fileSize: 0
        };
      }
      
      const stats = await fs.stat(csvPath);
      const accounts = await this.loadAccountsFromCSV(csvPath);
      
      return {
        exists: true,
        totalAccounts: accounts.length,
        fileSize: stats.size,
        lastModified: stats.mtime,
        filePath: csvPath
      };
      
    } catch (error) {
      this.logger.error('Failed to get CSV stats:', error);
      return {
        exists: false,
        error: error.message
      };
    }
  }

  async cleanupDuplicates(filePath = null) {
    try {
      const accounts = await this.loadAccountsFromCSV(filePath);
      const uniqueAccounts = [];
      const seenEmails = new Set();
      
      for (const account of accounts) {
        if (!seenEmails.has(account.email)) {
          uniqueAccounts.push(account);
          seenEmails.add(account.email);
        }
      }
      
      const duplicatesCount = accounts.length - uniqueAccounts.length;
      
      if (duplicatesCount > 0) {
        await this.exportAccounts(uniqueAccounts, filePath);
        this.logger.info(`Removed ${duplicatesCount} duplicate accounts from CSV`);
      }
      
      return {
        originalCount: accounts.length,
        uniqueCount: uniqueAccounts.length,
        duplicatesRemoved: duplicatesCount
      };
      
    } catch (error) {
      this.logger.error('Duplicate cleanup failed:', error);
      throw error;
    }
  }

  async mergeCSVFiles(filePaths, outputPath) {
    try {
      const allAccounts = [];
      
      for (const filePath of filePaths) {
        const accounts = await this.loadAccountsFromCSV(filePath);
        allAccounts.push(...accounts);
      }
      
      // Remove duplicates
      const uniqueAccounts = [];
      const seenEmails = new Set();
      
      for (const account of allAccounts) {
        if (!seenEmails.has(account.email)) {
          uniqueAccounts.push(account);
          seenEmails.add(account.email);
        }
      }
      
      await this.exportAccounts(uniqueAccounts, outputPath);
      
      this.logger.info(`Merged ${filePaths.length} CSV files into ${outputPath}. Total unique accounts: ${uniqueAccounts.length}`);
      
      return {
        totalFiles: filePaths.length,
        totalAccounts: allAccounts.length,
        uniqueAccounts: uniqueAccounts.length,
        outputPath
      };
      
    } catch (error) {
      this.logger.error('CSV merge failed:', error);
      throw error;
    }
  }
}

module.exports = CSVExporter;