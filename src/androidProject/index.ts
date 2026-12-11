import JSZip from 'jszip';
import { BUILD_AND_MANIFEST_FILES } from './buildFiles';
import { CORE_ENGINE_FILES } from './coreEngineFiles';
import { UI_AND_UTIL_FILES } from './uiAndUtilFiles';
import { AndroidProjectFile } from './types';

export * from './types';

export const ANDROID_PROJECT_FILES: AndroidProjectFile[] = [
  ...BUILD_AND_MANIFEST_FILES,
  ...CORE_ENGINE_FILES,
  ...UI_AND_UTIL_FILES,
];

export async function downloadAndroidProjectZip(): Promise<void> {
  const zip = new JSZip();
  const rootFolder = zip.folder('PadCastPro-Android');
  if (!rootFolder) return;

  for (const file of ANDROID_PROJECT_FILES) {
    rootFolder.file(file.path, file.content);
  }

  // Include minimal ProGuard rules file so release builds succeed cleanly
  rootFolder.file(
    'app/proguard-rules.pro',
    `# Keep WebRTC JNI & Ktor CIO classes
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**
-keep class io.ktor.** { *; }
-dontwarn io.ktor.**
-keepattributes *Annotation*, InnerClasses
-keep class com.padcast.pro.model.** { *; }
`
  );

  // Include gradle.properties optimized for Android Studio + Kotlin 2.1 + Compose
  rootFolder.file(
    'gradle.properties',
    `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'PadCastPro-Android.zip';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
