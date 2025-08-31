const { ipcRenderer } = require('electron');

class GmailCreatorUI {
    constructor() {
        this.isCreating = false;
        this.currentStats = {
            success: 0,
            failed: 0,
            current: 0,
            total: 0
        };
        
        this.init();
    }

    init() {
        this.bindEvents();
        this.loadConfig();
        this.startStatusUpdates();
    }

    bindEvents() {
        // Button events
        document.getElementById('startBtn').addEventListener('click', () => this.startCreation());
        document.getElementById('stopBtn').addEventListener('click', () => this.stopCreation());
        document.getElementById('exportBtn').addEventListener('click', () => this.exportCSV());

        // IPC events
        ipcRenderer.on('creation-progress', (event, progress) => {
            this.updateProgress(progress);
        });

        // Auto-save configuration changes
        const configInputs = ['targetCount', 'outputPath', 'batchSize', 'delayBetween'];
        configInputs.forEach(id => {
            document.getElementById(id).addEventListener('change', () => this.saveConfig());
        });
    }

    async loadConfig() {
        try {
            const config = await ipcRenderer.invoke('get-config');
            
            document.getElementById('targetCount').value = config.targetAccountCount;
            document.getElementById('outputPath').value = config.output.csvPath;
            document.getElementById('batchSize').value = config.batchSize;
            document.getElementById('delayBetween').value = Math.floor(config.delayBetweenAccounts / 1000);
            
            this.log('Configuration loaded successfully', 'info');
        } catch (error) {
            this.showAlert('Failed to load configuration: ' + error.message, 'error');
        }
    }

    async saveConfig() {
        try {
            const config = {
                targetAccountCount: parseInt(document.getElementById('targetCount').value),
                'output.csvPath': document.getElementById('outputPath').value,
                batchSize: parseInt(document.getElementById('batchSize').value),
                delayBetweenAccounts: parseInt(document.getElementById('delayBetween').value) * 1000
            };

            await ipcRenderer.invoke('update-config', config);
            this.log('Configuration saved', 'info');
        } catch (error) {
            this.showAlert('Failed to save configuration: ' + error.message, 'error');
        }
    }

    async startCreation() {
        if (this.isCreating) {
            this.showAlert('Account creation already in progress', 'warning');
            return;
        }

        const targetCount = parseInt(document.getElementById('targetCount').value);
        
        if (targetCount < 2000) {
            this.showAlert('Target count must be at least 2000 accounts', 'error');
            return;
        }

        this.isCreating = true;
        this.updateUIForCreation(true);
        
        this.log(`Starting creation of ${targetCount} accounts...`, 'info');
        this.showAlert(`Starting creation of ${targetCount} Gmail accounts. This may take several hours.`, 'info');

        try {
            const result = await ipcRenderer.invoke('start-creation', { targetCount });
            
            if (result.success) {
                this.showAlert(`Account creation completed! Created: ${result.result.totalCreated}, Failed: ${result.result.failed}`, 'success');
                this.log(`Creation completed - Success: ${result.result.totalCreated}, Failed: ${result.result.failed}`, 'success');
                
                if (result.result.totalCreated >= 2000) {
                    this.showAlert('🎉 Minimum 2000 accounts created successfully! Ready for deployment.', 'success');
                }
            } else {
                this.showAlert('Account creation failed: ' + result.error, 'error');
                this.log('Creation failed: ' + result.error, 'error');
            }
        } catch (error) {
            this.showAlert('Creation error: ' + error.message, 'error');
            this.log('Creation error: ' + error.message, 'error');
        } finally {
            this.isCreating = false;
            this.updateUIForCreation(false);
        }
    }

    async stopCreation() {
        this.log('Stopping account creation...', 'warning');
        
        try {
            const result = await ipcRenderer.invoke('stop-creation');
            
            if (result.success) {
                this.showAlert('Account creation stopped', 'warning');
                this.log('Account creation stopped by user', 'warning');
            } else {
                this.showAlert('Failed to stop creation: ' + result.error, 'error');
            }
        } catch (error) {
            this.showAlert('Stop error: ' + error.message, 'error');
        }
    }

    async exportCSV() {
        try {
            const result = await ipcRenderer.invoke('select-csv-path');
            
            if (!result.canceled) {
                const exportResult = await ipcRenderer.invoke('export-csv', result.filePath);
                
                if (exportResult.success) {
                    this.showAlert(`CSV exported successfully to: ${exportResult.path}`, 'success');
                    this.log(`CSV exported to: ${exportResult.path}`, 'success');
                } else {
                    this.showAlert('Export failed: ' + exportResult.error, 'error');
                }
            }
        } catch (error) {
            this.showAlert('Export error: ' + error.message, 'error');
        }
    }

    updateProgress(progress) {
        this.currentStats.current = progress.current;
        this.currentStats.total = progress.total;
        
        // Update progress bar
        const percentage = progress.percentage;
        document.getElementById('progressFill').style.width = percentage + '%';
        document.getElementById('progressText').textContent = 
            `${progress.current} / ${progress.total} accounts created (${percentage.toFixed(1)}%)`;
        
        if (progress.recentAccount) {
            document.getElementById('currentAccountText').textContent = 
                `Latest account: ${progress.recentAccount}`;
        }
        
        // Show progress section
        document.getElementById('progressSection').classList.remove('hidden');
        
        this.log(`Progress: ${progress.current}/${progress.total} (${percentage.toFixed(1)}%) - ${progress.recentAccount}`, 'info');
    }

    updateUIForCreation(isCreating) {
        document.getElementById('startBtn').classList.toggle('hidden', isCreating);
        document.getElementById('stopBtn').classList.toggle('hidden', !isCreating);
        
        // Disable config inputs during creation
        const inputs = ['targetCount', 'outputPath', 'batchSize', 'delayBetween'];
        inputs.forEach(id => {
            document.getElementById(id).disabled = isCreating;
        });
    }

    async startStatusUpdates() {
        setInterval(async () => {
            try {
                const status = await ipcRenderer.invoke('get-status');
                
                if (status.stats) {
                    this.updateStats(status.stats);
                }
                
                this.isCreating = status.isCreating;
                this.updateUIForCreation(this.isCreating);
                
            } catch (error) {
                // Silent fail for status updates
            }
        }, 2000);
    }

    updateStats(stats) {
        document.getElementById('statSuccess').textContent = stats.successCount || 0;
        document.getElementById('statFailed').textContent = stats.failureCount || 0;
        
        const total = (stats.successCount || 0) + (stats.failureCount || 0);
        const successRate = total > 0 ? ((stats.successCount || 0) / total * 100).toFixed(1) : 0;
        document.getElementById('statRate').textContent = successRate;
        
        if (stats.currentVPNInfo && stats.currentVPNInfo.currentIP) {
            document.getElementById('statVpnIP').textContent = stats.currentVPNInfo.currentIP;
        }
    }

    log(message, type = 'info') {
        const logContainer = document.getElementById('logContainer');
        const timestamp = new Date().toLocaleTimeString();
        const logEntry = document.createElement('div');
        
        logEntry.className = `log-entry log-${type}`;
        logEntry.innerHTML = `[${timestamp}] ${message}`;
        
        logContainer.appendChild(logEntry);
        logContainer.scrollTop = logContainer.scrollHeight;
        
        // Limit log entries to prevent memory issues
        const entries = logContainer.children;
        if (entries.length > 100) {
            logContainer.removeChild(entries[0]);
        }
    }

    showAlert(message, type = 'info') {
        const alertContainer = document.getElementById('alertContainer');
        const alert = document.createElement('div');
        
        alert.className = `alert alert-${type}`;
        alert.textContent = message;
        
        alertContainer.appendChild(alert);
        
        // Remove alert after 5 seconds
        setTimeout(() => {
            if (alert.parentNode) {
                alert.parentNode.removeChild(alert);
            }
        }, 5000);
    }
}

// Initialize the UI when the DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new GmailCreatorUI();
});