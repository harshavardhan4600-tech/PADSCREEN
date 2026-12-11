# Keep WebRTC JNI & Ktor CIO classes
-keep class org.webrtc.** { *; }
-dontwarn org.webrtc.**
-keep class io.ktor.** { *; }
-dontwarn io.ktor.**
-keepattributes *Annotation*, InnerClasses
-keep class com.padcast.pro.model.** { *; }
