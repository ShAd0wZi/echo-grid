import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const androidDir = path.join(root, "android");
const appDir = path.join(androidDir, "app");
const resDir = path.join(appDir, "src", "main", "res");

if (!fs.existsSync(appDir)) {
  console.error("Android project not found. Run `cap add android` first.");
  process.exit(1);
}

// 1. Copy Echo Grid launcher icons into every mipmap bucket
const icon512 = path.join(root, "public", "icon-512.png");
const icon192 = path.join(root, "public", "icon-192.png");
const iconMaskable = path.join(root, "public", "icon-maskable-512.png");

const mipmapBuckets = [
  { dir: "mipmap-mdpi", src: icon192 },
  { dir: "mipmap-hdpi", src: icon192 },
  { dir: "mipmap-xhdpi", src: icon192 },
  { dir: "mipmap-xxhdpi", src: icon512 },
  { dir: "mipmap-xxxhdpi", src: icon512 },
];

for (const bucket of mipmapBuckets) {
  const targetDir = path.join(resDir, bucket.dir);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.copyFileSync(bucket.src, path.join(targetDir, "ic_launcher.png"));
  fs.copyFileSync(bucket.src, path.join(targetDir, "ic_launcher_round.png"));
  fs.copyFileSync(iconMaskable, path.join(targetDir, "ic_launcher_foreground.png"));
}

// Remove default Capacitor vector foreground/background XMLs so Android 8+ uses our Echo Grid icons
for (const stale of [
  path.join(resDir, "drawable", "ic_launcher_background.xml"),
  path.join(resDir, "drawable-v24", "ic_launcher_foreground.xml"),
]) {
  if (fs.existsSync(stale)) {
    fs.rmSync(stale, { force: true });
  }
}

// Write clean adaptive icon XMLs referencing our obsidian color + maskable foreground PNG
const anydpiDir = path.join(resDir, "mipmap-anydpi-v26");
fs.mkdirSync(anydpiDir, { recursive: true });
const adaptiveIconXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;
fs.writeFileSync(path.join(anydpiDir, "ic_launcher.xml"), adaptiveIconXml);
fs.writeFileSync(path.join(anydpiDir, "ic_launcher_round.xml"), adaptiveIconXml);

// Replace adaptive icon background & app chrome colors with deep obsidian (#0B0F17)
const valuesDir = path.join(resDir, "values");
fs.mkdirSync(valuesDir, { recursive: true });

fs.writeFileSync(
  path.join(valuesDir, "ic_launcher_background.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0B0F17</color>
</resources>
`,
);

fs.writeFileSync(
  path.join(valuesDir, "colors.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#0B0F17</color>
    <color name="colorPrimaryDark">#0B0F17</color>
    <color name="colorAccent">#5EF2E6</color>
</resources>
`,
);

// Ensure dark window background & dark status/nav bars on launch (zero white flash)
const stylesPath = path.join(valuesDir, "styles.xml");
if (fs.existsSync(stylesPath)) {
  let styles = fs.readFileSync(stylesPath, "utf8");
  if (!styles.includes("android:windowBackground")) {
    styles = styles.replace(
      /(<style name="AppTheme\.NoActionBar"[^>]*>)/,
      `$1\n        <item name="android:windowBackground">@color/colorPrimary</item>\n        <item name="android:statusBarColor">@color/colorPrimary</item>\n        <item name="android:navigationBarColor">@color/colorPrimary</item>`,
    );
  }
  fs.writeFileSync(stylesPath, styles);
}

// 2. Patch android/app/build.gradle with monotonic versionCode/versionName + release signing & AAB config
const buildGradlePath = path.join(appDir, "build.gradle");
let gradle = fs.readFileSync(buildGradlePath, "utf8");

const rawCode = process.env.ANDROID_VERSION_CODE ?? process.env.GITHUB_RUN_NUMBER ?? "1";
const parsedCode = Number.parseInt(rawCode, 10);
const versionCode = Number.isFinite(parsedCode) && parsedCode > 0 ? parsedCode : 1;
const versionName = process.env.ANDROID_VERSION_NAME?.trim() || `2.0.${versionCode}`;

gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

const signingBlock = `    signingConfigs {
        release {
            def storePath = System.getenv("RELEASE_STORE_FILE")
            if (storePath) {
                storeFile file(storePath)
                storeType System.getenv("RELEASE_STORE_TYPE") ?: "PKCS12"
                storePassword System.getenv("RELEASE_STORE_PASSWORD")
                keyAlias System.getenv("RELEASE_KEY_ALIAS")
                keyPassword System.getenv("RELEASE_KEY_PASSWORD")
                enableV1Signing true
                enableV2Signing true
                enableV3Signing true
            }
        }
    }
    bundle {
        language {
            enableSplit = false
        }
        density {
            enableSplit = true
        }
        abi {
            enableSplit = true
        }
    }
    buildTypes {`;

if (!gradle.includes("signingConfigs {")) {
  gradle = gradle.replace(/buildTypes\s*\{/, signingBlock);
}

if (!gradle.includes("signingConfig signingConfigs.release")) {
  gradle = gradle.replace(
    /(buildTypes\s*\{\s*release\s*\{)/,
    `$1\n            signingConfig signingConfigs.release`,
  );
}

fs.writeFileSync(buildGradlePath, gradle);

// 3. Prepend Google's Maven Central GCS mirror before mavenCentral() to prevent CI 429 rate-limits
const mirrorLine = 'maven { url "https://maven-central.storage-download.googleapis.com/maven2/" }';
for (const relGradle of [
  "build.gradle",
  "settings.gradle",
  "app/build.gradle",
  "capacitor-cordova-android-plugins/build.gradle",
]) {
  const targetPath = path.join(androidDir, relGradle);
  if (!fs.existsSync(targetPath)) continue;
  const raw = fs.readFileSync(targetPath, "utf8");
  if (
    !raw.includes("mavenCentral()") ||
    raw.includes("maven-central.storage-download.googleapis.com")
  ) {
    continue;
  }
  const patched = raw.replace(/([ \t]*)mavenCentral\(\)/g, `$1${mirrorLine}\n$1mavenCentral()`);
  fs.writeFileSync(targetPath, patched);
}

console.log(`Prepared Android project: Echo Grid v${versionName} (code ${versionCode})`);
