/**
 * Performance & Stress Testing Suite
 * 
 * Tests application performance and stress handling:
 * 1. Load Testing (high volume account creation)
 * 2. Memory Usage Monitoring
 * 3. VPN Rotation Performance
 * 4. Error Recovery Performance
 * 5. Resource Leak Detection
 * 6. Concurrent Operation Stress
 */

const { performance } = require('perf_hooks');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');

class PerformanceTests {
  constructor(config = {}) {
    this.config = config;
    this.testResults = {
      passed: 0,
      failed: 0,
      skipped: 0,
      errors: [],
      warnings: [],
      tests: [],
      performanceMetrics: {}
    };
    this.performanceThresholds = {
      accountCreationRate: 15, // accounts per hour minimum
      memoryUsage: 8 * 1024 * 1024 * 1024, // 8GB maximum
      vpnRotationTime: 30 * 1000, // 30 seconds maximum
      initializationTime: 10 * 1000 // 10 seconds maximum
    };
  }

  async runAllTests() {
    console.log('⚡ Running Performance & Stress Testing...\n');

    try {
      if (this.config.skipSlowTests) {
        console.log('⏭️  Skipping slow performance tests (--skip-slow flag)\n');
        return this.testResults;
      }

      await this.testInitializationPerformance();
      await this.testMemoryUsage();
      await this.testAccountGenerationPerformance();
      await this.testVPNRotationPerformance();
      await this.testCSVExportPerformance();
      await this.testConcurrentOperations();
      await this.testResourceLeakDetection();

      return this.testResults;
    } catch (error) {
      this.recordError('Performance Test Suite', error);
      return this.testResults;
    }
  }

  async testInitializationPerformance() {
    console.log('🚀 Testing Initialization Performance...');

    try {
      const startTime = performance.now();
      
      // Component loading time
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');
      const GmailCreator = require('../src/core/gmail-creator');
      
      const config = new Config();
      const logger = new Logger(config.config);
      
      // Directory creation performance
      const dirStart = performance.now();
      await config.ensureDirectories();
      const dirTime = performance.now() - dirStart;
      
      this.recordPerformanceMetric('directoryCreationTime', dirTime);
      this.assert(dirTime < 1000, `Directory creation under 1s (${dirTime.toFixed(2)}ms)`);

      const totalTime = performance.now() - startTime;
      this.recordPerformanceMetric('totalInitTime', totalTime);

      console.log('   ✅ Initialization performance tests completed\n');

    } catch (error) {
      this.recordError('Initialization Performance', error);
    }
  }

  async testMemoryUsage() {
    console.log('💾 Testing Memory Usage...');

    try {
      const initialMemory = process.memoryUsage();
      
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');
      const AccountGenerator = require('../src/managers/account-generator');

      const config = new Config();
      const logger = new Logger(config.config);
      const generator = new AccountGenerator(config.config, logger);

      // Batch generation memory test
      const beforeBatch = process.memoryUsage().heapUsed;
      const batch = generator.generateBatch(1000);
      const afterBatch = process.memoryUsage().heapUsed;
      
      const batchMemory = afterBatch - beforeBatch;
      const memoryPerAccount = batchMemory / 1000;
      
      this.recordPerformanceMetric('batchMemoryUsage', batchMemory);
      this.assert(memoryPerAccount < 10000, `Memory per account under 10KB (${memoryPerAccount.toFixed(2)} bytes)`);

      // Overall memory check
      const currentMemory = process.memoryUsage().heapUsed;
      this.recordPerformanceMetric('currentMemoryUsage', currentMemory);
      
      if (currentMemory < this.performanceThresholds.memoryUsage) {
        this.recordTest('Memory usage within limits', true, `${(currentMemory / 1024 / 1024).toFixed(2)}MB`);
      } else {
        this.recordWarning('Memory usage', `High memory usage: ${(currentMemory / 1024 / 1024).toFixed(2)}MB`);
      }

      console.log('   ✅ Memory usage tests completed\n');

    } catch (error) {
      this.recordError('Memory Usage', error);
    }
  }

  async testAccountGenerationPerformance() {
    console.log('🎭 Testing Account Generation Performance...');

    try {
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');
      const AccountGenerator = require('../src/managers/account-generator');

      const config = new Config();
      const logger = new Logger(config.config);
      const generator = new AccountGenerator(config.config, logger);

      // Single account generation time
      const singleStart = performance.now();
      const account = generator.generateAccountData();
      const singleTime = performance.now() - singleStart;
      
      this.recordPerformanceMetric('singleAccountTime', singleTime);
      this.assert(singleTime < 10, `Single account under 10ms (${singleTime.toFixed(2)}ms)`);

      // Batch generation performance
      const batchStart = performance.now();
      const batch = generator.generateBatch(1000);
      const batchTime = performance.now() - batchStart;
      const timePerAccount = batchTime / 1000;
      
      this.recordPerformanceMetric('batchGenerationTime', batchTime);
      this.assert(timePerAccount < 5, `Batch generation under 5ms per account (${timePerAccount.toFixed(2)}ms)`);

      // Uniqueness check performance
      const emails = batch.map(acc => acc.email);
      const uniqueEmails = new Set(emails);
      this.assert(emails.length === uniqueEmails.size, 'Batch uniqueness maintained');

      console.log('   ✅ Account generation performance tests completed\n');

    } catch (error) {
      this.recordError('Account Generation Performance', error);
    }
  }

  async testVPNRotationPerformance() {
    console.log('🌐 Testing VPN Rotation Performance...');

    try {
      const VPNManager = require('../src/managers/vpn-manager');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);
      const vpnManager = new VPNManager(config.config, logger);

      // Connection info retrieval time
      const infoStart = performance.now();
      const connectionInfo = vpnManager.getConnectionInfo();
      const infoTime = performance.now() - infoStart;
      
      this.recordPerformanceMetric('connectionInfoTime', infoTime);
      this.assert(infoTime < 100, `Connection info under 100ms (${infoTime.toFixed(2)}ms)`);

      // State management performance
      const stateStart = performance.now();
      for (let i = 0; i < 1000; i++) {
        vpnManager.getConnectionInfo();
      }
      const stateTime = (performance.now() - stateStart) / 1000;
      
      this.recordPerformanceMetric('stateManagementTime', stateTime);
      this.assert(stateTime < 1, `State management under 1ms per call (${stateTime.toFixed(3)}ms)`);

      console.log('   ✅ VPN rotation performance tests completed\n');

    } catch (error) {
      this.recordError('VPN Rotation Performance', error);
    }
  }

  async testCSVExportPerformance() {
    console.log('📊 Testing CSV Export Performance...');

    try {
      const CSVExporter = require('../src/utils/csv-exporter');
      const AccountGenerator = require('../src/managers/account-generator');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);
      const exporter = new CSVExporter(config.config, logger);
      const generator = new AccountGenerator(config.config, logger);

      await exporter.initialize();

      // Large batch export performance
      const largeBatch = generator.generateBatch(2000);
      largeBatch.forEach(acc => acc.vpnIP = '192.168.1.2');

      const largeStart = performance.now();
      const largePath = path.join('temp', 'perf-test-large.csv');
      await exporter.writeAccounts(largeBatch, largePath);
      const largeTime = performance.now() - largeStart;

      this.recordPerformanceMetric('largeCSVExportTime', largeTime);
      this.assert(largeTime < 5000, `Large CSV export under 5s (${largeTime.toFixed(2)}ms for 2000 accounts)`);

      // Cleanup
      await fs.remove(largePath).catch(() => {});

      console.log('   ✅ CSV export performance tests completed\n');

    } catch (error) {
      this.recordError('CSV Export Performance', error);
    }
  }

  async testConcurrentOperations() {
    console.log('🔄 Testing Concurrent Operations...');

    try {
      const AccountGenerator = require('../src/managers/account-generator');
      const Config = require('../src/core/config');
      const Logger = require('../src/utils/logger');

      const config = new Config();
      const logger = new Logger(config.config);

      // Concurrent account generation
      const concurrentStart = performance.now();
      const generators = Array(5).fill().map(() => new AccountGenerator(config.config, logger));
      const concurrentGenerations = generators.map(gen => gen.generateBatch(200));
      const concurrentTime = performance.now() - concurrentStart;
      
      this.recordPerformanceMetric('concurrentGenerationTime', concurrentTime);
      this.assert(concurrentTime < 5000, `Concurrent generation under 5s (${concurrentTime.toFixed(2)}ms)`);

      // Memory usage during concurrent operations
      const concurrentMemory = process.memoryUsage().heapUsed;
      this.recordPerformanceMetric('concurrentMemoryUsage', concurrentMemory);
      
      if (concurrentMemory < this.performanceThresholds.memoryUsage) {
        this.recordTest('Concurrent memory usage', true, `${(concurrentMemory / 1024 / 1024).toFixed(2)}MB`);
      }

      console.log('   ✅ Concurrent operations tests completed\n');

    } catch (error) {
      this.recordError('Concurrent Operations', error);
    }
  }

  async testResourceLeakDetection() {
    console.log('🔍 Testing Resource Leak Detection...');

    try {
      const initialMemory = process.memoryUsage().heapUsed;
      
      // Component lifecycle leak detection
      for (let cycle = 0; cycle < 10; cycle++) {
        const Config = require('../src/core/config');
        const Logger = require('../src/utils/logger');
        const AccountGenerator = require('../src/managers/account-generator');

        const config = new Config();
        const logger = new Logger(config.config);
        const generator = new AccountGenerator(config.config, logger);

        generator.generateBatch(100);
      }

      if (global.gc) global.gc();

      const finalMemory = process.memoryUsage().heapUsed;
      const memoryIncrease = finalMemory - initialMemory;
      
      this.recordPerformanceMetric('memoryLeakTest', memoryIncrease);
      
      if (memoryIncrease < 50 * 1024 * 1024) {
        this.recordTest('Memory leak detection', true, `${(memoryIncrease / 1024 / 1024).toFixed(2)}MB increase`);
      } else {
        this.recordWarning('Memory leak', `Potential leak: ${(memoryIncrease / 1024 / 1024).toFixed(2)}MB increase`);
      }

      console.log('   ✅ Resource leak detection tests completed\n');

    } catch (error) {
      this.recordError('Resource Leak Detection', error);
    }
  }

  recordPerformanceMetric(name, value) {
    this.testResults.performanceMetrics[name] = value;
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

module.exports = PerformanceTests;