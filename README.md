# dietCase

Aplicativo Android desenvolvido com Expo, React Native, Expo Router e NativeWind.

## Desenvolvimento

```bash
npm ci
npm run android
```

O projeto usa npm e exige Node.js 24.12.0 ou superior para corresponder às dependências resolvidas no lockfile.

## CI/CD e DevSecOps

A pipeline e os passos para configurar os ambientes do GitHub, EAS, variáveis públicas do Firebase e proteções de branch estão documentados em [docs/DEVSECOPS.md](docs/DEVSECOPS.md).

Resumo dos gatilhos:

- Pull requests para `master`, `main` ou `develop`: validação, segurança e análise de dependências.
- Push em `master`/`main`: CI.
- Push em `develop` (se criada): CI reutilizável seguido de build APK de homologação.
- Tags `vMAJOR.MINOR.PATCH`: CI seguido de build AAB de produção, com aprovação do Environment `production`.
- Execução manual: CI ou build `preview`/`production`; produção só é permitida a partir de `master` e ainda exige aprovação do Environment.

Não há publicação automática na Google Play. O build AAB é armazenado como artefato do GitHub Actions para distribuição ou publicação manual posterior.
