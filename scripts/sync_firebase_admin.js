const fs = require("fs");
const path = require("path");

const credPath = path.resolve("firebase-admin.json");
const envPath = path.resolve(".env");

if (!fs.existsSync(credPath)) {
  console.error("firebase-admin.json not found");
  process.exit(1);
}

const cred = JSON.parse(fs.readFileSync(credPath, "utf8"));
console.log("Found service account for project:", cred.project_id);
console.log("Client email:", cred.client_email);

let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";

// Format private key as single line with literal \n
const formattedKey = cred.private_key.replace(/\r/g, "").replace(/\n/g, "\\n");

const updates = {
  FIREBASE_ADMIN_PROJECT_ID: cred.project_id,
  FIREBASE_ADMIN_CLIENT_EMAIL: cred.client_email,
  FIREBASE_ADMIN_PRIVATE_KEY: formattedKey,
  GOOGLE_APPLICATION_CREDENTIALS: "./firebase-admin.json"
};

for (const [key, val] of Object.entries(updates)) {
  const regex = new RegExp(`^${key}=.*$`, "m");
  const newLine = `${key}="${val}"`;
  if (regex.test(envContent)) {
    envContent = envContent.replace(regex, newLine);
  } else {
    envContent += `\n${newLine}`;
  }
}

fs.writeFileSync(envPath, envContent, "utf8");
console.log("Updated .env successfully with Firebase Admin credentials!");
