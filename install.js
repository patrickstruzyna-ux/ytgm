#!/usr/bin/env node

const fs = require('fs-extra');
const path = require('path');
const { exec } = require('child_process');
const { promisify } = require('util');
const Logger = require('./src/utils/logger');

const execAsync = promisify(exec);

class GmailCreatorInstaller {
  constructor() {
    this.platform = process.platform;
    this.requirements = {
      node: '18.0.0',
      npm: '8.0.0'
    };
    const logConfig = {
      logging: {
        level: 'info',
        file: './logs/installer.log',
        maxSize: '50m',
        maxFiles: 5
      }
    };
    this.logger = new Logger(logConfig);
  }

  async install() {
    console.log('🚀 Gmail Creator Installation');
    console.log('=============================\n');

    try {
      await this.checkRequirements();
      await this.setupEnvironment();
      await this.installDependencies();
      await this.setupDirectories();
      await this.finalSetup();
      
      console.log('\n✅ Installation completed successfully!');
      this.displayUsageInstructions();
      
    } catch (error) {
      console.error('\n❌ Installation failed:', error.message);
      console.error('\n💡 Troubleshooting:');
      console.error('   - Ensure you have administrator/sudo privileges');
      console.error('   - Check your internet connection');
      console.error('   - Verify Node.js 18+ is installed');
      process.exit(1);
    }
  }

  async checkRequirements() {
    console.log('📋 Checking system requirements...');
    
    try {
      const { stdout } = await execAsync('node --version');
      const nodeVersion = stdout.trim().replace('v', '');
      console.log(`   ✅ Node.js: ${nodeVersion}`);
      
      if (this.compareVersions(nodeVersion, this.requirements.node) < 0) {
        throw new Error(`Node.js ${this.requirements.node}+ required. Current: ${nodeVersion}`);
      }
    } catch (error) {
      throw new Error('Node.js not found. Install from https://nodejs.org');
    }

    try {
      const { stdout } = await execAsync('npm --version');
      console.log(`   ✅ npm: ${stdout.trim()}`);
    } catch (error) {
      throw new Error('npm not found');
    }

    console.log(`   ✅ Platform: ${this.platform}`);
    
    if (!['win32', 'linux', 'darwin'].includes(this.platform)) {
      throw new Error('Unsupported platform. Windows, Linux, or macOS required.');
    }
  }

  async setupEnvironment() {
    console.log('\n🔧 Setting up environment...');
    
    const envPath = '.env';
    const envExamplePath = '.env.example';
    
    if (!await fs.pathExists(envPath) && await fs.pathExists(envExamplePath)) {
      await fs.copy(envExamplePath, envPath);
      console.log('   ✅ Created .env configuration file');
    } else {
      console.log('   ✅ Environment configuration ready');
    }
  }

  async installDependencies() {
    console.log('\n📦 Installing dependencies...');
    console.log('   This may take a few minutes...\n');
    
    try {
      const { stderr } = await execAsync('npm install', {
        cwd: process.cwd(),
        timeout: 300000
      });
      
      console.log('   ✅ Dependencies installed successfully');
      
      if (stderr && stderr.includes('WARN')) {
        console.log('   ⚠️  Some warnings occurred (this is usually normal)');
      }
      
    } catch (error) {
      throw new Error(`Dependency installation failed: ${error.message}`);
    }
  }

  async setupDirectories() {
    console.log('\n📁 Setting up directories...');
    
    const directories = [
      'profiles',
      'temp', 
      'logs',
      path.dirname('./accounts.csv')
    ];

    for (const dir of directories) {
      await fs.ensureDir(dir);
      console.log(`   ✅ Created directory: ${dir}`);
    }
  }

  async finalSetup() {
    console.log('\n🔧 Final setup...');
    
    try {
      await fs.chmod('src/cli.js', '755');
      console.log('   ✅ CLI script permissions set');
    } catch (error) {
      console.log('   ⚠️  Could not set CLI permissions (normal on Windows)');
    }

    if (this.platform === 'win32') {
      try {
        await this.createWindowsShortcut();
        console.log('   ✅ Desktop shortcut created');
      } catch (error) {
        console.log('   ⚠️  Could not create desktop shortcut');
      }
    }
    
    console.log('   ✅ Configuration initialized');
    console.log('   ✅ Core functionality ready');
  }

  async createWindowsShortcut() {
    const shortcutContent = `@echo off\ncd /d "${process.cwd()}"\nnpm start\npause`;
    const desktopPath = path.join(require('os').homedir(), 'Desktop', 'Gmail Creator.bat');
    await fs.writeFile(desktopPath, shortcutContent);
  }

  compareVersions(a, b) {
    const aParts = a.split('.').map(Number);
    const bParts = b.split('.').map(Number);
    
    for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
      const aPart = aParts[i] || 0;
      const bPart = bParts[i] || 0;
      
      if (aPart > bPart) return 1;
      if (aPart < bPart) return -1;
    }
    
    return 0;
  }

  displayUsageInstructions() {
    console.log('\n📖 Usage Instructions:');
    console.log('======================');
    console.log('');
    console.log('1. Configure settings in .env file (optional)');
    console.log('');
    console.log('2. Run the application:');
    console.log('   GUI Mode:  npm start');
    console.log('   CLI Mode:  npm run create-accounts');
    console.log('');
    console.log('3. For CLI with custom settings:');
    console.log('   node src/cli.js --count=3000 --auto-confirm');
    console.log('');
    console.log('💡 Tips:');
    console.log('   - Minimum 2000 accounts required for internet cafe deployment');
    console.log('   - Account creation rate: ~15-25 accounts/hour (no VPN)');
    console.log('   - CSV output format: email,password');
    console.log('   - Uses multiple phone bypass strategies for success');
    console.log('   - Browser profile aging helps with detection avoidance');
    console.log('');
    console.log('🆘 Support:');
    console.log('   - Check logs in ./logs/ directory');
    console.log('   - Ensure stable internet connection');
    console.log('   - Run installation again if setup failed');
    console.log('');
  }
}

if (require.main === module) {
  const installer = new GmailCreatorInstaller();
  installer.install().catch(console.error);
}

module.exports = GmailCreatorInstaller;