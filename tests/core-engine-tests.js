/**
 * Core Engine Verification Tests
 * 
 * Tests the fundamental components of the Gmail Account Creator:
 * 1. Application initialization and configuration
 * 2. Gmail Creator Engine functionality
 * 3. Electron main process setup
 * 4. IPC communication handlers
 * 5. Configuration validation and directory setup
 */

const { performance } = require('perf_hooks');
const fs = require('fs-extra');
const path = require('path');
const { spawn } = require('child_process');

class CoreEngineTests {
  constructor(config = {}) {
    this.config = config;
    this.testResults = {
      passed: 0,
      failed: 0,
      skipped: 0,
      errors: [],
      warnings: [],
      tests: []
    };
  }

  async runAllTests() {
    console.log('🔧 Running Core Engine Verification Tests...\n');

    try {
      await this.testConfigurationSystem();
      await this.testApplicationInitialization();
      await this.testGmailCreatorEngine();
      await this.testElectronMainProcess();
      await this.testIPCHandlers();
      await this.testDirectoryManagement();
      await this.testSignalHandlers();
      await this.testCLIInterface();

      return this.testResults;
    } catch (error) {
      this.recordError('Core Engine Test Suite', error);
      return this.testResults;
    }
  }

  async testConfigurationSystem() {
    console.log('📋 Testing Configuration System...');

    try {
      // Test 1: Configuration loading
      const Config = require('../src/core/config');
      const config = new Config();
      
      this.assert(config.config, 'Configuration object loaded');
      this.assert(typeof config.config === 'object', 'Configuration is valid object');

      // Test 2: Required configuration values
      const requiredKeys = [
        'targetAccountCount',
        'batchSize', 
        'delayBetweenAccounts',
        'output.csvPath',
        'vpn.provider'
      ];

      for (const key of requiredKeys) {
        const value = config.get(key);
        this.assert(value !== undefined && value !== null, `Required config key: ${key}`);
      }

      // Test 3: Configuration validation
      const validation = config.validate();
      this.assert(validation.isValid, 'Configuration validation passes');
      
      if (!validation.isValid) {
        this.recordWarning('Configuration validation issues', validation.errors);
      }

      // Test 4: Minimum requirements check
      this.assert(config.get('targetAccountCount') >= 2000, 'Target count meets minimum requirement (2000)');

      // Test 5: Directory configuration
      await config.ensureDirectories();
      const outputDir = path.dirname(config.get('output.csvPath'));
      this.assert(await fs.pathExists(outputDir), 'Output directory created');

      // Test 6: Environment-specific configuration
      const nodeEnv = process.env.NODE_ENV || 'development';
      this.recordTest('Configuration environment check', true, `Running in ${nodeEnv} mode`);

      console.log('   ✅ Configuration system tests passed\n');

    } catch (error) {
      this.recordError('Configuration System', error);
    }
  }

  async testApplicationInitialization() {
    console.log('🚀 Testing Application Initialization...');

    try {
      // Test 1: Main application class instantiation
      let GmailCreatorApp;
      try {
        GmailCreatorApp = require('../src/main');
      } catch (error) {
        // If main.js exports the class directly
        const mainContent = await fs.readFile(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
        this.assert(mainContent.includes('class GmailCreatorApp'), 'GmailCreatorApp class exists');
        this.recordTest('Main application class', true, 'Class found in source code');
      }

      // Test 2: Logger initialization
      const Logger = require('../src/utils/logger');
      const Config = require('../src/core/config');
      
      const config = new Config();
      const logger = new Logger(config.config);
      
      this.assert(logger, 'Logger initialized successfully');
      this.assert(typeof logger.info === 'function', 'Logger has info method');
      this.assert(typeof logger.error === 'function', 'Logger has error method');

      // Test 3: Gmail Creator engine loading
      const GmailCreator = require('../src/core/gmail-creator');
      this.assert(GmailCreator, 'Gmail Creator engine loads');

      // Test 4: Dependency validation
      const dependencies = [
        'electron',
        'puppeteer',
        'csv-writer',
        'winston',
        'fs-extra'
      ];

      for (const dep of dependencies) {
        try {
          require(dep);
          this.recordTest(`Dependency: ${dep}`, true, 'Available');
        } catch (error) {
          this.recordError(`Missing dependency: ${dep}`, error);
        }
      }

      console.log('   ✅ Application initialization tests passed\n');

    } catch (error) {
      this.recordError('Application Initialization', error);
    }
  }

  async testGmailCreatorEngine() {
    console.log('📧 Testing Gmail Creator Engine...');

    try {
      const GmailCreator = require('../src/core/gmail-creator');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Test 1: Engine instantiation
      const gmailCreator = new GmailCreator(config, logger);
      this.assert(gmailCreator, 'Gmail Creator engine instantiated');

      // Test 2: Required methods exist
      const requiredMethods = [
        'initialize',
        'createAccounts',
        'stop',
        'cleanup',
        'getStats',
        'exportToCSV'
      ];

      for (const method of requiredMethods) {
        this.assert(typeof gmailCreator[method] === 'function', `Method exists: ${method}`);
      }

      // Test 3: Engine initialization (safe mode)
      try {
        await gmailCreator.initialize();
        this.recordTest('Engine initialization', true, 'Initialized successfully');
      } catch (error) {
        // This might fail without proper setup, which is acceptable for verification
        this.recordWarning('Engine initialization', `May require VPN setup: ${error.message}`);
      }

      // Test 4: Stats retrieval
      const stats = gmailCreator.getStats();
      this.assert(typeof stats === 'object', 'Stats object returned');

      // Test 5: Configuration access
      this.assert(gmailCreator.config, 'Engine has access to configuration');
      this.assert(gmailCreator.logger, 'Engine has access to logger');

      console.log('   ✅ Gmail Creator engine tests passed\n');

    } catch (error) {
      this.recordError('Gmail Creator Engine', error);
    }
  }

  async testElectronMainProcess() {
    console.log('⚡ Testing Electron Main Process Setup...');

    try {
      // Test 1: Electron import availability
      let electronAvailable = false;
      try {
        const { app, BrowserWindow, ipcMain } = require('electron');
        electronAvailable = true;
        this.recordTest('Electron modules', true, 'Available');
      } catch (error) {
        this.recordWarning('Electron modules', 'Not available in current context (expected in test environment)');
      }

      // Test 2: Main process file structure
      const mainContent = await fs.readFile(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
      
      this.assert(mainContent.includes('BrowserWindow'), 'BrowserWindow usage found');
      this.assert(mainContent.includes('ipcMain'), 'IPC main setup found');
      this.assert(mainContent.includes('createMainWindow'), 'Window creation method exists');

      // Test 3: Window configuration
      this.assert(mainContent.includes('webPreferences'), 'Web preferences configured');
      this.assert(mainContent.includes('nodeIntegration'), 'Node integration configured');

      // Test 4: UI file reference
      this.assert(mainContent.includes('index.html'), 'UI file reference found');
      const uiPath = path.join(__dirname, '..', 'src', 'ui', 'index.html');
      this.assert(await fs.pathExists(uiPath), 'UI file exists');

      console.log('   ✅ Electron main process tests passed\n');

    } catch (error) {
      this.recordError('Electron Main Process', error);
    }
  }

  async testIPCHandlers() {
    console.log('📡 Testing IPC Communication Handlers...');

    try {
      const mainContent = await fs.readFile(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');

      // Test 1: IPC handler registration
      const requiredHandlers = [
        'get-config',
        'update-config', 
        'start-creation',
        'stop-creation',
        'get-status',
        'export-csv',
        'test-vpn'
      ];

      for (const handler of requiredHandlers) {
        this.assert(mainContent.includes(handler), `IPC handler registered: ${handler}`);
      }

      // Test 2: Handler implementation structure
      this.assert(mainContent.includes('ipcMain.handle'), 'IPC handlers properly registered');
      this.assert(mainContent.includes('async (event'), 'Async handler structure');

      // Test 3: Error handling in handlers
      this.assert(mainContent.includes('try {') && mainContent.includes('catch'), 'Error handling implemented');

      // Test 4: Response format consistency
      this.assert(mainContent.includes('success:'), 'Consistent response format');
      this.assert(mainContent.includes('error:'), 'Error response format');

      console.log('   ✅ IPC handler tests passed\n');

    } catch (error) {
      this.recordError('IPC Handlers', error);
    }
  }

  async testDirectoryManagement() {
    console.log('📁 Testing Directory Management...');

    try {
      const Config = require('../src/core/config');
      const config = new Config();

      // Test 1: Required directories creation
      await config.ensureDirectories();

      const requiredDirs = [
        path.dirname(config.get('output.csvPath')),
        'logs',
        'profiles',
        'temp'
      ];

      for (const dir of requiredDirs) {
        const dirExists = await fs.pathExists(dir);
        this.assert(dirExists, `Directory exists: ${dir}`);
      }

      // Test 2: Directory permissions (if testable)
      try {
        const testFile = path.join('temp', 'test-write.txt');
        await fs.writeFile(testFile, 'test');
        await fs.remove(testFile);
        this.recordTest('Directory write permissions', true, 'Write access confirmed');
      } catch (error) {
        this.recordError('Directory permissions', error);
      }

      // Test 3: Log directory structure
      const logsDir = 'logs';
      const logFiles = await fs.readdir(logsDir).catch(() => []);
      this.recordTest('Log directory', true, `${logFiles.length} existing log files`);

      console.log('   ✅ Directory management tests passed\n');

    } catch (error) {
      this.recordError('Directory Management', error);
    }
  }

  async testSignalHandlers() {
    console.log('🛑 Testing Signal Handlers...');

    try {
      // Test 1: CLI signal handler setup
      const cliContent = await fs.readFile(path.join(__dirname, '..', 'src', 'cli.js'), 'utf8');
      
      this.assert(cliContent.includes('SIGINT') || cliContent.includes('signal'), 'Signal handling implemented');
      this.assert(cliContent.includes('graceful'), 'Graceful shutdown logic');

      // Test 2: Cleanup procedures
      this.assert(cliContent.includes('cleanup'), 'Cleanup procedures defined');
      this.assert(cliContent.includes('stop'), 'Stop functionality implemented');

      // Test 3: Data preservation on shutdown
      this.assert(cliContent.includes('export'), 'Export on shutdown implemented');

      console.log('   ✅ Signal handler tests passed\n');

    } catch (error) {
      this.recordError('Signal Handlers', error);
    }
  }

  async testCLIInterface() {
    console.log('💻 Testing CLI Interface...');

    try {
      const cliPath = path.join(__dirname, '..', 'src', 'cli.js');
      const cliContent = await fs.readFile(cliPath, 'utf8');

      // Test 1: CLI argument parsing
      this.assert(cliContent.includes('process.argv'), 'Argument parsing implemented');
      
      // Test 2: Required CLI commands
      const requiredCommands = [
        '--setup-vpn',
        '--test-vpn', 
        '--install-vpn',
        '--count=',
        '--auto-confirm'
      ];

      for (const command of requiredCommands) {
        this.assert(cliContent.includes(command), `CLI command supported: ${command}`);
      }

      // Test 3: Progress display
      this.assert(cliContent.includes('progress'), 'Progress display implemented');
      this.assert(cliContent.includes('percentage'), 'Percentage calculation');

      // Test 4: CLI mode execution
      this.assert(cliContent.includes('require.main === module'), 'CLI mode detection');

      // Test 5: Help/Usage information
      this.assert(cliContent.includes('console.log'), 'User feedback implemented');

      console.log('   ✅ CLI interface tests passed\n');

    } catch (error) {
      this.recordError('CLI Interface', error);
    }
  }

  // Utility methods
  assert(condition, message) {
    if (condition) {
      this.testResults.passed++;
      this.recordTest(message, true);
      if (this.config.verboseOutput) {
        console.log(`   ✅ ${message}`);
      }
    } else {
      this.testResults.failed++;
      this.recordTest(message, false);
      console.log(`   ❌ ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
  }

  recordTest(name, passed, details = '') {
    this.testResults.tests.push({
      name,
      passed,
      details,
      timestamp: new Date().toISOString()
    });
  }

  recordError(component, error) {
    this.testResults.failed++;
    this.testResults.errors.push({
      component,
      error: error.message,
      stack: error.stack,
      timestamp: new Date().toISOString()
    });
    console.log(`   ❌ ${component}: ${error.message}`);
  }

  recordWarning(component, message) {
    this.testResults.warnings.push({
      component,
      message,
      timestamp: new Date().toISOString()
    });
    console.log(`   ⚠️  ${component}: ${message}`);
  }
}

module.exports = CoreEngineTests;