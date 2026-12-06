# Politique de sécurité

Arnod manipule des jetons, des mots de passe, des certificats et envoie des requêtes réseau : la
sécurité compte. Merci de nous aider à la préserver.

## Versions prises en charge

Seule la **dernière version publiée** reçoit des correctifs de sécurité
([releases](https://github.com/juliencorre/Arnod/releases)).

## Signaler une vulnérabilité

**N'ouvrez pas d'issue publique.** Utilisez le signalement privé de GitHub :

1. Ouvrez l'onglet [**Security**](https://github.com/juliencorre/Arnod/security) du dépôt.
2. Cliquez sur **Report a vulnerability**.
3. Décrivez le problème : version, système, étapes pour reproduire, impact estimé, et si possible
   une piste de correction.

Vous recevrez un accusé de réception sous **7 jours**. Nous visons une première analyse sous 14
jours, puis un correctif et sa publication coordonnée avec vous. Avec votre accord, vous êtes
cité dans les notes de la version qui corrige la faille.

## Ce qui est dans le périmètre

- fuite ou écriture d'un secret en clair (coffre du système, `opencollection.yml`, journaux,
  commandes cURL copiées, rapports) ;
- contournement de la vérification TLS (elle ne peut jamais être coupée) ;
- exécution de code hors du bac à sable des scripts (QuickJS, sans disque ni réseau) ;
- contournement de la CSP ou de la capacité Tauri de la WebView ;
- chaîne de mise à jour : signature minisign, manifeste, paquet ;
- lecture ou écriture de fichiers hors du projet ouvert.

## Hors périmètre

- le contenu des API que vous testez avec Arnod ;
- une machine déjà compromise, ou un accès physique au poste ;
- les vulnérabilités de dépendances sans effet démontrable sur Arnod (signalez-les plutôt par une
  pull request de mise à jour ; Dependabot surveille déjà le dépôt).
