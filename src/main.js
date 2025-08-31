const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs-extra');
const Config = require('./core/config');
const Logger = require('./utils/logger');
const GmailCreator = require('./core/gmail-creator');

class GmailCreatorApp {
  constructor() {
    this.config = new Config();
    this.logger = new Logger(this.config.config);
    this.mainWindow = null;
    this.gmailCreator = null;
    this.isCreating = false;
  }

  async initialize() {
    await this.config.ensureDirectories();
    
    const validation = this.config.validate();
    if (!validation.isValid) {
      this.logger.error('Configuration validation failed:', validation.errors);
      throw new Error(`Configuration errors: ${validation.errors.join(', ')}`);
    }

    this.gmailCreator = new GmailCreator(this.config, this.logger);
    await this.gmailCreator.initialize();
    this.setupElectron();
  }

  setupElectron() {
    // Disable GPU acceleration to prevent crashes in headless environments
    app.commandLine.appendSwitch('--disable-gpu');
    app.commandLine.appendSwitch('--disable-gpu-sandbox');
    app.commandLine.appendSwitch('--no-sandbox');
    app.commandLine.appendSwitch('--disable-software-rasterizer');
    app.commandLine.appendSwitch('--disable-dev-shm-usage');
    app.commandLine.appendSwitch('--disable-features=VizDisplayCompositor');
    
    app.whenReady().then(() => {
      this.createMainWindow();
      this.setupIpcHandlers();
    });

    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') {
        app.quit();
      }
    });

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        this.createMainWindow();
      }
    });
  }

  createMainWindow() {
    this.mainWindow = new BrowserWindow({
      width: 1200,
      height: 800,
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: false
      },
      title: 'Gmail Creator - Internet Cafe Account Automation',
      icon: path.join(__dirname, 'assets', 'icon.png'),
      show: false // Don't show until ready
    });

    this.mainWindow.loadFile(path.join(__dirname, 'ui', 'index.html'));

    // Show window when ready to prevent flashing
    this.mainWindow.once('ready-to-show', () => {
      this.mainWindow.show();
    });

    if (process.env.NODE_ENV === 'development') {
      this.mainWindow.webContents.openDevTools();
    }
  }

  setupIpcHandlers() {
    // Get current configuration
    ipcMain.handle('get-config', async () => {
      return this.config.config;
    });

    // Update configuration
    ipcMain.handle('update-config', async (event, newConfig) => {
      try {
        Object.assign(this.config.config, newConfig);
        return { success: true };
      } catch (error) {
        this.logger.error('Failed to update config:', error);
        return { success: false, error: error.message };
      }
    });

    // Start account creation
    ipcMain.handle('start-creation', async (event, options = {}) => {
      if (this.isCreating) {
        return { success: false, error: 'Account creation already in progress' };
      }

      try {
        this.isCreating = true;
        const targetCount = options.targetCount || this.config.get('targetAccountCount');
        
        this.logger.sessionStart(targetCount);
        
        // Start creation process
        const result = await this.gmailCreator.createAccounts(targetCount, (progress) => {
          // Send progress updates to UI
          this.mainWindow.webContents.send('creation-progress', progress);
        });

        this.isCreating = false;
        this.logger.sessionComplete(result.successCount, result.failureCount);
        
        return { 
          success: true, 
          result: {
            totalCreated: result.successCount,
            failed: result.failureCount,
            csvPath: result.csvPath
          }
        };
      } catch (error) {
        this.isCreating = false;
        this.logger.error('Account creation failed:', error);
        return { success: false, error: error.message };
      }
    });

    // Stop account creation
    ipcMain.handle('stop-creation', async () => {
      if (this.gmailCreator) {
        await this.gmailCreator.stop();
        this.isCreating = false;
        return { success: true };
      }
      return { success: false, error: 'No creation process to stop' };
    });

    // Get creation status
    ipcMain.handle('get-status', async () => {
      return {
        isCreating: this.isCreating,
        stats: this.gmailCreator ? this.gmailCreator.getStats() : null
      };
    });

    // Export accounts to CSV
    ipcMain.handle('export-csv', async (event, filePath) => {
      try {
        if (this.gmailCreator) {
          await this.gmailCreator.exportToCSV(filePath);
          return { success: true, path: filePath };
        }
        return { success: false, error: 'No accounts to export' };
      } catch (error) {
        this.logger.error('CSV export failed:', error);
        return { success: false, error: error.message };
      }
    });

    // Open file dialog for CSV output location
    ipcMain.handle('select-csv-path', async () => {
      const result = await dialog.showSaveDialog(this.mainWindow, {
        title: 'Save Accounts CSV',
        defaultPath: 'accounts.csv',
        filters: [
          { name: 'CSV Files', extensions: ['csv'] },
          { name: 'All Files', extensions: ['*'] }
        ]
      });

      return result;
    });
  }

  async shutdown() {
    if (this.gmailCreator) {
      await this.gmailCreator.cleanup();
    }
    this.logger.info('Application shutdown complete');
  }
}

// CLI mode support
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--cli')) {
    // Run in CLI mode
    const GmailCreatorCLI = require('./cli');
    const cli = new GmailCreatorCLI();
    cli.run().catch(console.error);
  } else {
    // Run Electron app
    const gmailApp = new GmailCreatorApp();
    
    // Add error handling for GPU issues
    process.on('uncaughtException', (error) => {
      if (error.message.includes('GPU') || error.message.includes('gpu')) {
        console.log('\n⚠️  Electron GUI failed due to GPU issues. Please use CLI mode instead:');
        console.log('   node src/cli.js --count=2000 --auto-confirm\n');
        process.exit(1);
      }
      throw error;
    });
    
    gmailApp.initialize().catch((error) => {
      console.error('Failed to initialize Gmail Creator:', error);
      console.log('\n💡 Try using CLI mode: node src/cli.js --count=2000 --auto-confirm\n');
      process.exit(1);
    });

    process.on('beforeExit', async () => {
      await gmailApp.shutdown();
    });
  }
}

module.exports = GmailCreatorApp;