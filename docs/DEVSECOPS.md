# CI/CD e DevSecOps

Este documento descreve a automação do dietCase, um aplicativo Expo/React Native Android-only, e as configurações externas necessárias para habilitá-la no GitHub e no Expo Application Services (EAS).

## Arquitetura

### `.github/workflows/ci.yml`

Workflow reutilizável e executável manualmente:

- Pull requests direcionados a `master`, `main` ou `develop`.
- Push em `master` ou `main`.
- `workflow_dispatch`.
- `workflow_call` para que o workflow de build valide o mesmo commit antes de iniciar uma compilação.

Jobs independentes:

1. **Code quality and Expo validation** — `npm ci`, verificação de arquivos de credenciais rastreados, ESLint, TypeScript, testes se um script `test` existir, Prettier se estiver instalado, Expo Doctor, validação do package Android e export JavaScript Android.
2. **npm audit** — examina dependências diretas e transitivas e publica o JSON como artefato.
3. **PR dependency review** — examina dependências introduzidas/atualizadas no PR.
4. **CodeQL** — análise estática de JavaScript/TypeScript e publicação de resultados no GitHub Code Scanning quando disponível no repositório.
5. **Gitleaks** — examina o histórico Git completo com saída redigida; publica SARIF como artefato.
6. **zizmor** — analisa os workflows GitHub Actions e apresenta findings como anotações na execução.

O repositório atualmente não possui testes, configuração Prettier ou Docker/IaC. A pipeline não inventa testes nem declara verificações de infraestrutura inexistentes. O comando de testes é condicional e passa a executar `npm run test` se essa suíte for adicionada.

### `.github/workflows/build-android.yml`

Executa CI como pré-requisito antes de compilar:

- Push em `develop`: perfil EAS `preview`, APK de distribuição interna e GitHub Environment `staging`.
- Tag de release `vMAJOR.MINOR.PATCH`: perfil EAS `production`, AAB para loja e Environment `production`.
- Execução manual: permite escolher `preview` ou `production`; compilação manual de produção só pode partir de `master`.

O workflow exige que o `version` no `app.json` corresponda à tag de release. A produção usa `autoIncrement` remoto do EAS para o `android.versionCode`. O artefato é baixado pelo runner e enviado ao GitHub Actions sem imprimir nem expor a URL assinada temporária do EAS. Nenhum build é submetido automaticamente à Google Play.

### `.github/dependabot.yml`

Abre atualizações semanais para dependências npm e GitHub Actions. Os PRs gerados passam pelos mesmos checks obrigatórios.

## Ferramentas e políticas de segurança

| Ferramenta          | Escopo                                                    | Resultado e limite                                                                                                         |
| ------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| ESLint / TypeScript | Qualidade e erros estáticos no código JS/TS               | Falha bloqueia a execução.                                                                                                 |
| Expo Doctor         | Compatibilidade e configuração Expo                       | Não substitui a compilação nativa no EAS.                                                                                  |
| `npm audit`         | CVEs conhecidas em dependências npm diretas e transitivas | Relatório JSON em artefato; bloqueia por padrão em `high` ou `critical`.                                                   |
| Dependency Review   | Dependências alteradas no PR                              | Bloqueia alterações com severidade igual ou acima do threshold.                                                            |
| CodeQL              | Padrões estáticos de segurança JS/TS                      | Não analisa o APK em runtime nem código nativo gerado; Code Scanning depende da disponibilidade do recurso no repositório. |
| Gitleaks            | Segredos reconhecíveis no histórico Git                   | SARIF redigido como artefato. Não detecta todo tipo de segredo; credenciais revogadas ainda devem ser rotacionadas.        |
| zizmor              | Permissões, actions e padrões inseguros em workflows      | Anotações no check e logs da execução; não exige GitHub Advanced Security.                                                 |
| Dependabot          | Atualizações automatizadas de dependências e actions      | Atualizações são propostas em PRs e não são aplicadas diretamente à branch.                                                |

O threshold do audit é configurável pela variável de repositório `AUDIT_BLOCK_LEVEL` (`critical`, `high`, `moderate` ou `low`). O padrão é `high`. O input manual do CI pode selecionar um threshold para aquela execução, mas recomenda-se manter `high` para os checks obrigatórios de PR. O pipeline não aplica `npm audit fix --force` automaticamente: atualizações major podem exigir migração e revisão.

Não há análise dinâmica de APK, emulador, DAST, SAST de código nativo, Docker ou IaC configurada. OWASP MASVS/MASTG são referências para revisão e testes mobile futuros; não são apresentados como scans automatizados desta pipeline. CodeQL e Gitleaks cobrem apenas o escopo que suas ferramentas realmente analisam.

## Configuração obrigatória no GitHub

### Branch protection / Rulesets

No GitHub, configure Rulesets ou Branch protection para `master` (e `main`/`develop`, se usadas):

1. Exigir Pull Request antes do merge.
2. Exigir que a branch esteja atualizada com a base, se compatível com o fluxo do projeto.
3. Exigir os checks do workflow `CI`: `Code quality and Expo validation`, `npm audit`, `PR dependency review`, `CodeQL JavaScript and TypeScript`, `Gitleaks secret scan` e `zizmor GitHub Actions analysis`.
4. Ativar a regra para exigir que todos os checks obrigatórios estejam aprovados e impedir bypass não autorizado.
5. Proteger tags `v*` contra criação/alteração não autorizada, de acordo com o processo de release.

O nome exato dos status checks pode aparecer como `CI / <nome do job>` na interface do GitHub. Se não houver execução recente, execute primeiro o workflow para que os nomes estejam disponíveis. YAML no repositório não consegue ativar sozinho Branch Protection/Rulesets.

### GitHub Environments e Secrets

Crie os Environments:

- **`staging`**: usado em builds de `develop` e no perfil manual `preview`.
- **`production`**: configure required reviewers e restrinja branches/tags permitidas conforme a política de release. O perfil de produção só executa após a aprovação.

Em cada Environment, cadastre:

- `EXPO_TOKEN` (Secret): token de acesso EAS com permissões mínimas necessárias para buildar o projeto. Não use token pessoal com privilégios maiores do que o necessário.

Os seis valores `EXPO_PUBLIC_FIREBASE_*` não são credenciais privadas: são incorporados ao bundle do cliente. Configure-os como **Variables** do GitHub se o export do CI importar `config/firebase.ts`, e como variáveis dos ambientes `preview` e `production` no painel EAS para o build remoto:

- `EXPO_PUBLIC_FIREBASE_API_KEY`
- `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `EXPO_PUBLIC_FIREBASE_PROJECT_ID`
- `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `EXPO_PUBLIC_FIREBASE_APP_ID`

Não cadastre service account, chave privada ou credencial administrativa Firebase no app ou em qualquer variável `EXPO_PUBLIC_*`. O arquivo `google-services.json` e arquivos `.env` locais não devem ser versionados; Gitleaks e uma verificação explícita de arquivos rastreados ajudam a detectar exposição.

## Configuração EAS e builds

O projeto ainda precisa ser associado a um projeto Expo EAS real. Depois de autenticar na conta proprietária:

1. Execute `npx eas-cli@27.11.0 init` no projeto.
2. Revise e versione o `extra.eas.projectId` real gerado em `app.json`. Não invente um UUID.
3. Configure credenciais Android de assinatura no EAS (ou no provedor de credenciais selecionado).
4. Crie as variáveis EAS nos ambientes `preview` e `production`.
5. Crie os GitHub Environments e cadastre `EXPO_TOKEN`.
6. Execute um build manual `preview` de homologação antes de habilitar o fluxo de release.

Formatos gerados:

- Preview: APK instalável para distribuição interna.
- Produção: Android App Bundle (`.aab`) para upload posterior à Google Play.

Para publicar uma versão:

1. Atualize `expo.version` em `app.json`.
2. Faça merge da alteração aprovada em `master`.
3. Crie e envie uma tag que corresponda exatamente à versão, por exemplo `v1.2.0`.
4. Aprove o job pelo Environment `production`.
5. Baixe o AAB nos artefatos da execução e faça a publicação na Play Console após revisão.

É possível iniciar builds manualmente em **Actions → Android EAS Build → Run workflow**. O build `production` requer `master`, Environment protegido e aprovação. Builds de PR nunca recebem `EXPO_TOKEN` e não iniciam EAS Build.

## Relatórios e bloqueios

- **npm audit**: artefato `npm-audit-<run_id>` com JSON e tabela resumida no Step Summary.
- **Gitleaks**: artefato SARIF `gitleaks-sarif-<run_id>`; findings bloqueiam o job.
- **zizmor**: anotações de finding no check e logs do job.
- **CodeQL**: resultados em Security / Code Scanning quando o recurso estiver habilitado para o repositório.
- **Dependency Review**: anotações no PR e status bloqueante conforme o threshold.
- **Build Android**: artefato `android-<profile>-<version>-<commit>` no workflow de build.

Um achado de severidade alta/crítica no audit bloqueia o check por padrão. O relatório deve ser revisado, e a dependência atualizada para uma versão compatível ou a exceção avaliada explicitamente; não se deve ignorar um resultado apenas para liberar merge. Para scanners estáticos, confirme o contexto do finding e faça correção ou documente uma exceção temporária com responsável e prazo fora desta configuração automática.

## Pronto para produção

Antes do primeiro build real, é necessário: vincular o projeto EAS, validar credenciais de assinatura, popular variáveis EAS/GitHub, criar os Environments e revisores, configurar Rulesets/Branch Protection e revisar/remediar as vulnerabilidades atuais reportadas por `npm audit`. Não existe integração de submissão à Google Play nesta implementação. Os resultados de scans locais e as dependências do serviço remoto devem ser reavaliados continuamente.
