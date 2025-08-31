#!/usr/bin/env node

/**
 * Gmail Account Creator - Comprehensive Application Verification Test Suite
 * 
 * This is the main verification system that tests all aspects of the application
 * according to the design document specifications. It includes:
 * 
 * 1. Core Engine Verification
 * 2. Manager Component Verification
 * 3. Integration Testing
 * 4. Performance & Stress Testing
 * 5. Security & Compliance Testing
 * 6. End-to-End Verification Workflows
 * 7. User Interface Verification
 * 8. Error Handling & Recovery Testing
 */

const fs = require('fs-extra');
const path = require('path');
const { performance } = require('perf_hooks');
const os = require('os');

// Import test modules
const CoreEngineTests = require('./tests/core-engine-tests');
const ManagerTests = require('./tests/manager-tests');
const IntegrationTests = require('./tests/integration-tests');
const PerformanceTests = require('./tests/performance-tests');
const SecurityTests = require('./tests/security-tests');
const EndToEndTests = require('./tests/end-to-end-tests');
const UITests = require('./tests/ui-tests');
const ErrorHandlingTests = require('./tests/error-handling-tests');

class ApplicationVerificationSuite {
  constructor() {
    this.testResults = {
      startTime: null,
      endTime: null,
      totalTests: 0,
      passedTests: 0,
      failedTests: 0,
      skippedTests: 0,
      categories: {},
      errors: [],
      warnings: [],
      performance: {},
      systemInfo: this.getSystemInfo()
    };
    
    this.testConfig = {
      skipSlowTests: false,
      skipVPNTests: false,
      skipE2ETests: false,
      verboseOutput: true,
      generateReport: true,
      reportPath: './verification-report.json'
    };
  }

  getSystemInfo() {
    return {
      platform: os.platform(),
      arch: os.arch(),
      nodeVersion: process.version,
      totalMemory: os.totalmem(),
      freeMemory: os.freemem(),
      cpus: os.cpus().length,
      timestamp: new Date().toISOString()
    };
  }

  async runFullVerification(options = {}) {
    console.log('🔍 Gmail Account Creator - Full Application Verification');
    console.log('========================================================\n');

    // Merge options with defaults
    Object.assign(this.testConfig, options);

    this.testResults.startTime = performance.now();

    try {
      // Run verification tests in order of importance
      await this.runTestCategory('Core Engine', CoreEngineTests);
      await this.runTestCategory('Manager Components', ManagerTests);
      await this.runTestCategory('Integration', IntegrationTests);
      
      if (!this.testConfig.skipSlowTests) {
        await this.runTestCategory('Performance & Stress', PerformanceTests);
      }
      
      await this.runTestCategory('Security & Compliance', SecurityTests);
      
      if (!this.testConfig.skipE2ETests) {
        await this.runTestCategory('End-to-End Workflows', EndToEndTests);
      }
      
      await this.runTestCategory('User Interface', UITests);
      await this.runTestCategory('Error Handling & Recovery', ErrorHandlingTests);

      this.testResults.endTime = performance.now();
      
      // Generate final report
      await this.generateVerificationReport();
      this.displayFinalResults();

    } catch (error) {
      console.error('❌ Verification suite failed:', error.message);
      this.testResults.endTime = performance.now();
      this.testResults.errors.push({
        category: 'Suite',
        error: error.message,
        timestamp: new Date().toISOString()
      });
      
      if (this.testConfig.generateReport) {
        await this.generateVerificationReport();
      }
      
      throw error;
    }
  }

  async runTestCategory(categoryName, TestClass) {
    console.log(`\n📋 ${categoryName} Verification`);
    console.log('='.repeat(50));

    const categoryStart = performance.now();
    const categoryResults = {
      passed: 0,
      failed: 0,
      skipped: 0,
      errors: [],
      warnings: [],
      duration: 0,
      tests: []
    };

    try {
      const testInstance = new TestClass(this.testConfig);
      const results = await testInstance.runAllTests();
      
      categoryResults.passed = results.passed;
      categoryResults.failed = results.failed;
      categoryResults.skipped = results.skipped || 0;
      categoryResults.errors = results.errors || [];
      categoryResults.warnings = results.warnings || [];
      categoryResults.tests = results.tests || [];
      
      // Update overall results
      this.testResults.totalTests += results.passed + results.failed;
      this.testResults.passedTests += results.passed;
      this.testResults.failedTests += results.failed;
      this.testResults.skippedTests += results.skipped || 0;
      this.testResults.errors.push(...results.errors || []);
      this.testResults.warnings.push(...results.warnings || []);

    } catch (error) {
      console.error(`❌ ${categoryName} tests failed: ${error.message}`);
      categoryResults.failed++;
      categoryResults.errors.push({
        test: 'Category Initialization',
        error: error.message,
        timestamp: new Date().toISOString()
      });
      
      this.testResults.totalTests++;
      this.testResults.failedTests++;
      this.testResults.errors.push({
        category: categoryName,
        error: error.message,
        timestamp: new Date().toISOString()
      });
    }

    categoryResults.duration = performance.now() - categoryStart;
    this.testResults.categories[categoryName] = categoryResults;

    // Display category summary
    const successRate = categoryResults.passed + categoryResults.failed > 0 
      ? (categoryResults.passed / (categoryResults.passed + categoryResults.failed) * 100).toFixed(1)
      : 0;
    
    console.log(`\n📊 ${categoryName} Summary:`);
    console.log(`   ✅ Passed: ${categoryResults.passed}`);
    console.log(`   ❌ Failed: ${categoryResults.failed}`);
    console.log(`   ⏭️  Skipped: ${categoryResults.skipped}`);
    console.log(`   📈 Success Rate: ${successRate}%`);
    console.log(`   ⏱️  Duration: ${(categoryResults.duration / 1000).toFixed(2)}s`);
    
    if (categoryResults.warnings.length > 0) {
      console.log(`   ⚠️  Warnings: ${categoryResults.warnings.length}`);
    }
  }

  async generateVerificationReport() {
    const duration = this.testResults.endTime - this.testResults.startTime;
    const successRate = this.testResults.totalTests > 0 
      ? (this.testResults.passedTests / this.testResults.totalTests * 100).toFixed(2)
      : 0;

    const report = {
      metadata: {
        testSuiteVersion: '1.0.0',
        applicationVersion: this.getApplicationVersion(),
        generatedAt: new Date().toISOString(),
        duration: duration,
        systemInfo: this.testResults.systemInfo
      },
      summary: {
        totalTests: this.testResults.totalTests,
        passedTests: this.testResults.passedTests,
        failedTests: this.testResults.failedTests,
        skippedTests: this.testResults.skippedTests,
        successRate: parseFloat(successRate),
        overallStatus: this.testResults.failedTests === 0 ? 'PASS' : 'FAIL',
        readyForProduction: this.isProductionReady()
      },
      categories: this.testResults.categories,
      errors: this.testResults.errors,
      warnings: this.testResults.warnings,
      recommendations: this.generateRecommendations(),
      nextSteps: this.generateNextSteps()
    };

    if (this.testConfig.generateReport) {
      await fs.writeJson(this.testConfig.reportPath, report, { spaces: 2 });
      console.log(`\n📄 Detailed report saved to: ${this.testConfig.reportPath}`);
    }

    return report;
  }

  isProductionReady() {
    const criticalCategoriesPass = [
      'Core Engine',
      'Manager Components', 
      'Security & Compliance'
    ].every(category => {
      const cat = this.testResults.categories[category];
      return cat && cat.failed === 0;
    });

    const overallSuccessRate = this.testResults.totalTests > 0 
      ? (this.testResults.passedTests / this.testResults.totalTests * 100)
      : 0;

    return criticalCategoriesPass && overallSuccessRate >= 95;
  }

  generateRecommendations() {
    const recommendations = [];
    
    // Check each category for issues
    Object.entries(this.testResults.categories).forEach(([category, results]) => {
      if (results.failed > 0) {
        recommendations.push({
          category,
          priority: 'HIGH',
          message: `Fix ${results.failed} failing tests in ${category}`,
          details: results.errors.map(e => e.error)
        });
      }
      
      if (results.warnings.length > 0) {
        recommendations.push({
          category,
          priority: 'MEDIUM',
          message: `Address ${results.warnings.length} warnings in ${category}`,
          details: results.warnings.map(w => w.message || w)
        });
      }
    });

    // Performance recommendations
    if (this.testResults.categories['Performance & Stress']) {
      const perfCategory = this.testResults.categories['Performance & Stress'];
      if (perfCategory.warnings.length > 0) {
        recommendations.push({
          category: 'Performance',
          priority: 'MEDIUM',
          message: 'Consider performance optimizations',
          details: ['Monitor memory usage during long runs', 'Optimize VPN rotation timing']
        });
      }
    }

    return recommendations;
  }

  generateNextSteps() {
    const steps = [];
    
    if (this.isProductionReady()) {
      steps.push('✅ Application is ready for production deployment');
      steps.push('🚀 You can start creating Gmail accounts for internet cafe deployment');
      steps.push('📊 Monitor the first production run and validate CSV output format');
    } else {
      steps.push('⚠️  Fix failing tests before production deployment');
      steps.push('🔧 Address high-priority recommendations');
      steps.push('🧪 Re-run verification after fixes');
    }

    steps.push('📚 Review USAGE.md for deployment instructions');
    steps.push('🔐 Ensure VPN credentials are properly configured');
    steps.push('💾 Setup regular backups of generated accounts');

    return steps;
  }

  displayFinalResults() {
    const duration = (this.testResults.endTime - this.testResults.startTime) / 1000;
    const successRate = this.testResults.totalTests > 0 
      ? (this.testResults.passedTests / this.testResults.totalTests * 100).toFixed(1)
      : 0;

    console.log('\n' + '='.repeat(60));
    console.log('📊 FINAL VERIFICATION RESULTS');
    console.log('='.repeat(60));
    
    console.log(`\n🎯 Overall Status: ${this.isProductionReady() ? '✅ READY FOR PRODUCTION' : '❌ NOT READY'}`);
    console.log(`\n📈 Test Statistics:`);
    console.log(`   Total Tests: ${this.testResults.totalTests}`);
    console.log(`   ✅ Passed: ${this.testResults.passedTests}`);
    console.log(`   ❌ Failed: ${this.testResults.failedTests}`);
    console.log(`   ⏭️  Skipped: ${this.testResults.skippedTests}`);
    console.log(`   📊 Success Rate: ${successRate}%`);
    console.log(`   ⏱️  Total Duration: ${duration.toFixed(2)} seconds`);

    if (this.testResults.errors.length > 0) {
      console.log(`\n🚨 Critical Issues Found: ${this.testResults.errors.length}`);
      this.testResults.errors.slice(0, 5).forEach((error, index) => {
        console.log(`   ${index + 1}. ${error.category || 'General'}: ${error.error}`);
      });
      
      if (this.testResults.errors.length > 5) {
        console.log(`   ... and ${this.testResults.errors.length - 5} more (see report)`);
      }
    }

    if (this.testResults.warnings.length > 0) {
      console.log(`\n⚠️  Warnings: ${this.testResults.warnings.length} (see report for details)`);
    }

    console.log('\n📄 For detailed analysis, check: ' + this.testConfig.reportPath);
  }

  getApplicationVersion() {
    try {
      const packageJson = require('./package.json');
      return packageJson.version;
    } catch (error) {
      return 'unknown';
    }
  }
}

// CLI execution
if (require.main === module) {
  const args = process.argv.slice(2);
  const options = {
    skipSlowTests: args.includes('--skip-slow'),
    skipVPNTests: args.includes('--skip-vpn'),
    skipE2ETests: args.includes('--skip-e2e'),
    verboseOutput: !args.includes('--quiet'),
    generateReport: !args.includes('--no-report')
  };

  const suite = new ApplicationVerificationSuite();
  
  suite.runFullVerification(options)
    .then(() => {
      console.log('\n🏁 Verification completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n💥 Verification failed:', error.message);
      process.exit(1);
    });
}

module.exports = ApplicationVerificationSuite;