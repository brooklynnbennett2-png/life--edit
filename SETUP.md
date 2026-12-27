# Setting up your planner (free, about 20–30 minutes)

A computer or iPad makes this easier. You need a Google account and a GitHub account. No credit card.
Do not choose "Upgrade" or "Blaze" anywhere.

## 1. Create the Firebase project
1. Go to console.firebase.google.com and choose **Create a project** (name it `life-edit`). Analytics: off.
2. **Authentication** > Get started > Sign-in method > enable **Email/Password**.
3. **Firestore Database** > Create database > pick a US region > **production mode**.

## 2. Lock the database
Firestore > **Rules**: replace everything with the contents of `firestore.rules`, then **Publish**.

## 3. Connect the app
1. Project settings (gear) > Your apps > the web icon `</>` > register the app.
2. Copy the `firebaseConfig` values.
3. In `config.js`, replace the last line with:
   `export const firebaseConfig = { apiKey: "...", authDomain: "...", projectId: "...", appId: "..." };`

## 4. Put it online (GitHub Pages)
1. On github.com create a new **public** repository, e.g. `life-edit`. Public means the code is visible; your planner data is not in it.
2. **Add file > Upload files**: upload every file from the unzipped folder, then Commit. Never upload a backup file.
3. Settings > Pages > Deploy from a branch > `main` / root > Save.
4. After a few minutes your address appears: `https://YOURNAME.github.io/life-edit/`
5. In Firebase: Authentication > Settings > **Authorized domains** > add `YOURNAME.github.io`.

## 5. Make your account, then close the door
1. Open your address, choose **Create my account**, use a strong password you don't use elsewhere.
2. In Firebase: Authentication > Settings > User actions > turn **off** "Enable create (sign-up)".

## 6. Install on your devices
- iPhone / iPad: open the address in Safari > Share > **Add to Home Screen**.
- Computer: Chrome or Edge > the install icon in the address bar.
Sign in once on each.

## 7. Check syncing (please do this)
Add a brain dump item on your phone and watch it appear on another device. Edit it, check it off, delete it.
Then turn on airplane mode, add one, reconnect, and confirm it arrives.

## Backups
Settings > Download backup, once a month. Keep the file somewhere private; it is not encrypted.
