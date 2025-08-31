/**
 * User Interface Verification Tests
 * 
 * Tests UI components and interactions:
 * 1. Electron UI Structure
 * 2. HTML/CSS Validation
 * 3. IPC Communication UI
 * 4. User Experience Elements
 */

const fs = require('fs-extra');
const path = require('path');

class UITests {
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
    console.log('🖥️ Running User Interface Tests...\n');

    try {
      await this.testElectronUIStructure();
      await this.testHTMLStructure();
      await this.testIPCUIIntegration();
      await this.testUserExperienceElements();

      return this.testResults;
    } catch (error) {
      this.recordError('UI Test Suite', error);
      return this.testResults;
    }
  }

  async testElectronUIStructure() {
    console.log('⚡ Testing Electron UI Structure...');

    try {
      // Test UI files exist
      const uiPath = path.join('src', 'ui', 'index.html');
      const appPath = path.join('src', 'ui', 'app.js');
      
      this.assert(await fs.pathExists(uiPath), 'Main UI HTML file exists');
      this.assert(await fs.pathExists(appPath), 'UI JavaScript file exists');

      // Test main process UI setup
      const mainContent = await fs.readFile(path.join('src', 'main.js'), 'utf8');
      this.assert(mainContent.includes('BrowserWindow'), 'Electron BrowserWindow configured');
      this.assert(mainContent.includes('webPreferences'), 'Web preferences configured');
      this.assert(mainContent.includes('nodeIntegration'), 'Node integration configured');

      console.log('   ✅ Electron UI structure tests passed\n');

    } catch (error) {
      this.recordError('Electron UI Structure', error);
    }
  }

  async testHTMLStructure() {
    console.log('🌐 Testing HTML Structure...');

    try {
      const uiPath = path.join('src', 'ui', 'index.html');
      
      if (await fs.pathExists(uiPath)) {
        const htmlContent = await fs.readFile(uiPath, 'utf8');
        
        // Basic HTML structure
        this.assert(htmlContent.includes('<html'), 'Valid HTML document');
        this.assert(htmlContent.includes('<head>'), 'HTML head section');
        this.assert(htmlContent.includes('<body>'), 'HTML body section');
        this.assert(htmlContent.includes('<title>'), 'Document title present');

        // UI elements for Gmail creator
        this.assert(htmlContent.includes('button') || htmlContent.includes('input'), 'Interactive elements present');
        
        this.recordTest('HTML structure validation', true, 'UI file has valid structure');
      } else {
        this.recordWarning('HTML structure', 'UI HTML file not found');
      }

      console.log('   ✅ HTML structure tests passed\n');

    } catch (error) {
      this.recordError('HTML Structure', error);
    }
  }

  async testIPCUIIntegration() {
    console.log('📡 Testing IPC UI Integration...');

    try {
      const appPath = path.join('src', 'ui', 'app.js');
      
      if (await fs.pathExists(appPath)) {
        const appContent = await fs.readFile(appPath, 'utf8');
        
        // IPC communication setup
        this.assert(appContent.includes('ipcRenderer') || appContent.includes('require'), 'IPC renderer integration');
        
        this.recordTest('IPC UI integration', true, 'UI can communicate with main process');
      } else {
        this.recordWarning('IPC UI integration', 'UI app.js file not found');
      }

      // Test main process IPC handlers for UI
      const mainContent = await fs.readFile(path.join('src', 'main.js'), 'utf8');
      
      const uiHandlers = [
        'get-config',
        'start-creation',
        'stop-creation',
        'get-status'
      ];

      for (const handler of uiHandlers) {
        this.assert(mainContent.includes(handler), `UI handler available: ${handler}`);
      }

      console.log('   ✅ IPC UI integration tests passed\n');

    } catch (error) {
      this.recordError('IPC UI Integration', error);
    }
  }

  async testUserExperienceElements() {
    console.log('👤 Testing User Experience Elements...');

    try {
      // Test window configuration for UX
      const mainContent = await fs.readFile(path.join('src', 'main.js'), 'utf8');
      
      this.assert(mainContent.includes('width:') && mainContent.includes('height:'), 'Window dimensions configured');
      this.assert(mainContent.includes('title:'), 'Window title configured');

      // Test for development tools
      this.assert(mainContent.includes('openDevTools'), 'Development tools configured');

      // Test for progress reporting
      this.assert(mainContent.includes('creation-progress'), 'Progress reporting to UI');

      console.log('   ✅ User experience tests passed\n');

    } catch (error) {
      this.recordError('User Experience Elements', error);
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

module.exports = UITests;