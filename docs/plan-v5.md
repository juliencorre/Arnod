# Plan - Version 5 : remplacer SoapUI

**Version** 0.1 · **Date** 2026-12-09 · **Statut** En cours · **Base** V3 et V4 livrées (import
Postman compris)

Plan d'implémentation de la **V5** de la maquette : « Avec les scénarios et les jeux de données de
la V4, un projet SoapUI se reprend entier. » Il découle du plan d'ensemble
[`plan-maquette-complete.md`](plan-maquette-complete.md) (lots V5-A à V5-D) et respecte les règles
de [`CLAUDE.md`](../CLAUDE.md) et le design system (`docs/design-system/`).

Source : maquette, pages 4.3 « Schéma de suite » (4.3-f), 3.4 « Authentification » (3.4-c),
2.3 « Import » (2.3-e) et 3.5 « Mocks » (3.5-a à 3.5-d).

## 1. Objectif

À la fin de ce plan, Arnod :

- lit un contrat WSDL 1.1 (SOAP 1.1 et 1.2) rangé dans `contracts/` comme un contrat OpenAPI :
  service, opérations, adresse, `SOAPAction`, enveloppe d'exemple tirée du schéma XSD ;
- envoie une requête SOAP (une étape « SOAP » d'un test, ou une requête seule) : enveloppe XML avec
  variables, en-têtes SOAP ajoutés à l'envoi, assertions et extractions XPath, « SOAP Fault
  absent », WS-Addressing (Action, MessageID, To) et pièces jointes MTOM (4.3-f) ;
- ajoute WS-Security à l'enveloppe à chaque envoi : jeton d'identité (UsernameToken, mot de passe
  en clair ou condensé), horodatage, signature XML avec le certificat client de l'environnement ;
  l'onglet « Envoyé » montre l'enveloppe complète (3.4-c) ;
- reprend un projet SoapUI (XML) : interfaces WSDL, suites, cas et étapes en dossiers, tests et
  requêtes SOAP ou REST, assertions reprises sans code quand elles s'y prêtent, propriétés en
  variables, scripts Groovy signalés avec une réécriture proposée (2.3-e) ;
- simule un service (mock) d'après un contrat OpenAPI ou WSDL sur un port local : réponses
  d'exemple ou règles, journal en direct, appel inconnu ajouté au contrat en un clic, tests joués
  contre le mock, indicateur « N mocks actifs » (3.5-a à 3.5-d).

## 2. Maquettes

| Repère        | Écran                                        | Lot |
| ------------- | -------------------------------------------- | --- |
| 4.3-f         | Étape SOAP                                   | A   |
| 3.4-c         | WS-Security                                  | B   |
| 2.3-e         | Rapport d'import SoapUI                      | C   |
| 3.5-a à 3.5-d | Mocks : liste, règles, journal, barre d'état | D   |

## 3. Modèle et règles

- **Contrat WSDL** : fichier `.wsdl` (ou `.xml`) dans `contracts/`, lu par `contract::wsdl`
  (`SpecKind::Wsdl`). Chaque opération d'un `binding` SOAP devient une opération du contrat
  (`POST <chemin de soap:address>`, clé = nom de l'opération), avec son `SOAPAction`, sa version
  SOAP et l'élément de son message d'entrée.
- **Requête SOAP** : une requête du projet (`Request.protocol` `soap`, `Request.soap` :
  `SoapSpec`), écrite en `info.type: http` (`POST`, corps `xml` : l'enveloppe) ; l'opération, la
  version, l'action, WS-Addressing, les pièces jointes et WS-Security vont dans
  `extensions.arnod.soap.<chemin>` (le schéma OpenCollection n'a pas de SOAP), qui suivent
  renommages, copies et suppressions comme les WebSocket.
- **XPath** : une cible d'assertion ou une source d'extraction qui commence par `/` est une
  expression XPath lue dans le corps XML (`xml::xpath`, sous-ensemble écrit à la main).

| ID  | Règle                                                                                                                                                                                                                                          |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Un WSDL illisible ou sans binding SOAP n'est jamais écrit (comme un contrat OpenAPI) ; `import` et `wsdl:import` externes sont signalés, pas suivis.                                                                                           |
| R2  | Une opération WSDL crée une requête SOAP liée (`contract:<fichier>#<opération>`) : enveloppe d'exemple, `SOAPAction`, assertion « SOAP Fault absent » (`//Fault` n'existe pas) et durée par défaut.                                            |
| R3  | À l'envoi, SOAP 1.1 : `Content-Type: text/xml; charset=utf-8` et `SOAPAction: "<action>"` ; SOAP 1.2 : `application/soap+xml; charset=utf-8; action="<action>"`. Un en-tête écrit dans la requête prime.                                       |
| R4  | XPath : chemins absolus et relatifs (`/`, `//`), noms avec ou sans préfixe (comparés par nom local), `*`, `@attribut`, `text()`, prédicats `[n]`, `[nom='v']`, `[@a='v']`, `count(…)`, `local-name()`. La valeur est le texte du premier nœud. |
| R5  | WS-Addressing coché : `wsa:Action`, `wsa:MessageID` (`urn:uuid:` tiré à chaque envoi) et `wsa:To` (adresse résolue) ajoutés au `soap:Header` ; un en-tête `wsa:` déjà écrit n'est pas doublé.                                                  |
| R6  | MTOM : chaque pièce jointe (chemin relatif au projet, `fichiers/`) part en partie `multipart/related` (XOP) ; `cid:<nom du fichier>` dans l'enveloppe devient l'identifiant de la partie. Un fichier absent arrête l'envoi.                    |
| R7  | WS-Security (lot B) : en-tête `wsse:Security` ajouté au dernier moment, valeurs résolues (variables, coffre) ; jamais écrit dans le fichier ; « Envoyé » montre l'enveloppe complète, mot de passe masqué.                                     |
| R8  | Signature (lot B) : c14n exclusif, RSA-SHA256, référence au `Body` et au `Timestamp`, clé du certificat client de l'environnement (coffre, V3 lot D). Sans certificat pour l'hôte, l'envoi s'arrête et le dit.                                 |
| R9  | Import SoapUI (lot C) : rien n'est écrit dans le projet SoapUI ; un élément sans équivalent est signalé dans le rapport, jamais inventé ; un script Groovy reste signalé « à réécrire » avec la proposition sans code.                         |
| R10 | Mocks (lot D) : serveur du cœur sur `127.0.0.1`, un port par mock ; arrêtés à la sortie d'Arnod ; un appel sans endpoint reçoit un 404 qui liste les endpoints simulés.                                                                        |

## 4. Cas d'usage

| ID  | Cas d'usage                     | Comportement attendu                                                                                          | Lot | Priorité |
| --- | ------------------------------- | ------------------------------------------------------------------------------------------------------------- | --- | -------- |
| SO1 | Ajouter un contrat WSDL         | Coller, choisir un fichier ou une adresse : opérations listées sous le contrat (R1).                          | A   | Must     |
| SO2 | Créer les requêtes              | Une requête SOAP par opération (R2), enveloppe d'exemple.                                                     | A   | Must     |
| SO3 | Envoyer                         | En-têtes SOAP (R3), réponse XML mise en forme, « SOAP Fault absent ».                                         | A   | Must     |
| SO4 | Assertions et extractions XPath | Cible `//creditOk` (R4) ; l'extraction passe aux étapes suivantes du test.                                    | A   | Must     |
| SO5 | Étape SOAP d'un test            | « + Étape › SOAP » : service (contrats WSDL), opération, enveloppe, extraire, assertions, options (4.3-f).    | A   | Must     |
| SO6 | WS-Addressing et MTOM           | R5, R6.                                                                                                       | A   | Should   |
| WS1 | WS-Security                     | UsernameToken (texte ou condensé), horodatage, signature (R7, R8) ; chiffrement signalé « à venir ».          | B   | Must     |
| SU1 | Import SoapUI                   | Projet SoapUI → projet Arnod, rapport 2.3-e (R9).                                                             | C   | Must     |
| MK1 | Démarrer un mock                | D'après un contrat, port libre, réponses d'exemple (R10).                                                     | D   | Must     |
| MK2 | Règles et journal               | Réponse par règle (méthode, chemin, en-tête, corps), journal filtrable, « Ajouter cet endpoint au contrat… ». | D   | Must     |
| MK3 | Barre d'état                    | « N mocks actifs » : liste, arrêt, journal (3.5-d).                                                           | D   | Should   |

## 5. Hors périmètre

- WSDL 2.0, `wsdl:import` et `xsd:import` vers d'autres fichiers ou adresses (signalés).
- Chiffrement XML (WS-Security) : dessiné décoché en 3.4-c, signalé « à venir ».
- Scripts Groovy exécutés : ils restent signalés (proposition sans code à accepter).

## 6. Architecture

- `src-tauri/core/src/xml/` (pur) : lecture en arbre (`quick-xml`, déjà dans les dépendances
  transitives), écriture, XPath (R4), c14n exclusif (lot B).
- `contract/wsdl.rs` : lecture d'un WSDL en `Contract` (`SpecKind::Wsdl`) ; `generate` crée la
  requête SOAP ; `sample` fait l'enveloppe d'exemple depuis le XSD (types simples, séquences).
- `soap/` : `SoapSpec`, `store.rs` (`extensions.arnod.soap`), `envelope.rs` (en-têtes SOAP,
  WS-Addressing, MTOM), `security.rs` (lot B).
- `request/assertions.rs` et `request/extract.rs` : cible XPath.
- Interface : marque `SOAP`, onglet « Enveloppe » (`SoapEditor.vue` : enveloppe, opération,
  options), « + Étape › SOAP » ; `ImportReportTab` pour SoapUI ; `components/mocks/`.

## 7. Tâches

- [x] **A1** `xml/` : arbre, XPath (R4) ; assertions et extractions XPath.
- [x] **A2** `contract/wsdl.rs` : lecture, opérations, enveloppe d'exemple ; contrats WSDL dans
      `contracts/` (R1) ; requêtes créées (R2).
- [x] **A3** Requête SOAP : `Protocol::Soap`, `SoapSpec`, `extensions.arnod.soap`, envoi (R3, R5, R6).
- [x] **A4** Interface 4.3-f : marque, éditeur, étape SOAP, Vitest, aperçu, e2e.
- [x] **B1** WS-Security : UsernameToken, horodatage, signature (R7, R8), interface 3.4-c.
- [x] **C1** Import SoapUI (R9), rapport 2.3-e.
- [x] **D1** Mocks : serveur, réponses d'exemple, règles, journal (R10), 3.5-a à 3.5-c.
- [x] **D2** Barre d'état et tests joués contre le mock (3.5-d).

## 8. Décisions

| ID  | Question                                       | Décision (choix de Claude, sans validation)                                                                     |
| --- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Q1  | Où écrire ce qui est propre à SOAP ?           | `extensions.arnod.soap`, comme WebSocket : le fichier de requête reste une requête HTTP valide pour tout outil. |
| Q2  | XPath : crate ou sous-ensemble ?               | Sous-ensemble écrit à la main (R4), sur `quick-xml` : couvre les expressions des projets SoapUI courants.       |
| Q3  | Une étape SOAP est-elle une nature du schéma ? | Non : une étape requête dont la requête est SOAP (comme GraphQL et WebSocket) ; la liste l'affiche « SOAP ».    |
