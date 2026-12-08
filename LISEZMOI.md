# Exhortation Biblique en 1 clic — mise en ligne sur GitHub Pages

Contenu du dossier : index.html (l'application), manifest.json et sw.js (installation sur le téléphone), icon-192.png et icon-512.png (icône).

## 1. Mettre les fichiers sur GitHub
1. Sur github.com (compte Arnores), bouton « New repository ».
2. Nom : exhortation-biblique. Visibilité : Public (obligatoire pour GitHub Pages gratuit). Créer.
3. « uploading an existing file » : glisser les 5 fichiers, puis « Commit changes ».

## 2. Activer GitHub Pages
Settings > Pages > Source : « Deploy from a branch », Branch : main, dossier / (root) > Save.
Après 1 à 2 minutes, l'app est en ligne : https://arnores.github.io/exhortation-biblique/

## 3. Générer les messages

**Sans clé (gratuit)** : remplissez les réglages et l'inspiration, appuyez sur « Préparer le message », puis sur « Ouvrir Claude », « Ouvrir ChatGPT » ou « Ouvrir Gemini ». La demande est copiée ; collez-la dans l'IA si besoin. Copiez ensuite la réponse, collez-la dans l'app et appuyez sur « Mettre en page le message » pour la télécharger en Word ou PDF.

**Avec une clé API (facultatif, payant)** : la génération se fait directement dans l'app.
1. Créer un compte sur https://platform.claude.com/ et ajouter du crédit (Billing).
2. API Keys > Create Key, copier la clé (sk-ant-...).
3. Dans l'app, ouvrir « Clé API Claude », coller la clé, « Enregistrer la clé ».
La clé reste sur le téléphone ; elle n'est jamais dans les fichiers GitHub. Coût indicatif : 0,10 à 0,40 $ par message.

## 4. Installer sur le téléphone
Ouvrir le lien dans Chrome > menu ⋮ > « Ajouter à l'écran d'accueil ».

## 5. Application Android (APK)
Le dossier `android/` contient l'application Android : elle ouvre le site en plein écran (Trusted Web Activity), avec la même icône. Toute modification du site apparaît donc aussi dans l'application, sans la réinstaller.

À chaque modification du dossier `android/`, GitHub la compile tout seul (onglet Actions > « Application Android »). Sur la branche main, le fichier est publié ici :
https://github.com/Arnores/exhortation-biblique/releases/latest/download/exhortation-biblique.apk
Le lien « Télécharger l'application Android » en bas de l'app pointe vers ce fichier.

**Clé de signature (à faire une fois)** : Settings > Secrets and variables > Actions > New repository secret
- `ANDROID_KEYSTORE_B64` : contenu du fichier ANDROID_KEYSTORE_B64.txt
- `ANDROID_KEYSTORE_PASSWORD` : le mot de passe de MOT-DE-PASSE.txt
Gardez une copie de la clé (exhortation-release.keystore) en lieu sûr : sans elle, plus aucune mise à jour possible sur le Play Store.

**Enlever la barre d'adresse (facultatif)** : créer un dépôt public nommé `arnores.github.io`, y ajouter le fichier `.well-known/assetlinks.json` (copie de `android/assetlinks.json`), activer GitHub Pages sur ce dépôt.
