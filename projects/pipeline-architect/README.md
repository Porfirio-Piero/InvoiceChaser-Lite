# Pipeline Architect

[![Azure](https://img.shields.io/badge/Azure-DevOps-blue.svg)](https://azure.microsoft.com)
[![Bicep](https://img.shields.io/badge/IaC-Bicep-purple.svg)](https://learn.microsoft.com/azure/azure-resource-manager/bicep/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> Production-ready Azure DevOps pipeline for Bicep deployments with validation, security scanning, and approval gates.

## 🚀 Quick Start

```bash
git clone https://github.com/Porfirio-Piero/pipeline-architect.git
cd pipeline-architect

# Validate locally
./scripts/validate-bicep.ps1

# Deploy pipeline to Azure DevOps
# See SETUP-GUIDE.md for full instructions
```

## 📦 What's Included

- 📝 Multi-stage Azure DevOps pipeline (10 stages)
- 🔐 Security scanning (Checkov + Template Analyzer)
- 🔍 What-If analysis with destructive change detection
- ✅ Approval gates for staging/production
- 📊 Environment-specific parameters (Dev/Staging/Prod)
- 🧱 6 reusable Bicep modules
- 📚 400+ line setup guide

## 💻 Pipeline Stages

| Stage | Purpose |
|-------|---------|
| Validation | Bicep lint + compile |
| Security | Checkov + Template Analyzer |
| Preview (What-If) | Preview changes per environment |
| Approval | Manual gates for production |
| Deploy | Incremental deployment |

## 🏗️ Architecture

```
pipeline-architect/
├── pipelines/
│   └── azure-pipelines.yml   # Main pipeline
├── bicep/
│   ├── main.bicep            # Entry template
│   └── modules/              # 6 reusable modules
├── parameters/               # Environment configs
├── scripts/                  # Local validation
├── docs/
│   └── SETUP-GUIDE.md        # Complete setup
└── README.md                 # This file
```

## 🔧 Modules

- **monitoring** - Log Analytics + Application Insights
- **keyvault** - Secrets management with RBAC
- **networking** - VNet + subnets + Private Link
- **sqldb** - SQL Database with geo-replication
- **appconfig** - Feature flags + config store
- **appservice** - Web apps with auto-healing

## 📄 License

MIT License

---

**Made by** [Porfirio-Piero](https://github.com/Porfirio-Piero)