plugins { id("com.android.application") }

// The number of the version is written down once, in package.json next to the page.
val version = Regex("\"version\": \"((\\d+)\\.(\\d+)\\.(\\d+))\"").find(file("../../package.json").readText())!!.groupValues

android {
    namespace = "io.github.nodenexus.sbets"
    compileSdk = 36
    defaultConfig {
        applicationId = "io.github.nodenexus.sbets"
        minSdk = 26
        targetSdk = 36
        versionName = version[1]
        versionCode = version[2].toInt() * 10000 + version[3].toInt() * 100 + version[4].toInt()
    }
    signingConfigs {
        // The key of every published version. An update with another key is refused by the phone.
        getByName("debug") { }
    }
    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("debug")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    buildFeatures { buildConfig = true }
    // ./gradlew assembleDebug -PtestParts=<folder> puts a test server for updates into the debug build.
    (findProperty("testParts") as String?)?.let { sourceSets["debug"].res.srcDir("$it/res"); sourceSets["debug"].manifest.srcFile("$it/AndroidManifest.xml") }
}

dependencies { testImplementation("junit:junit:4.13.2") }

/** Puts the page, the same files as on the website, into the app. */
abstract class TakePage : DefaultTask() {
    @get:InputFiles @get:PathSensitive(PathSensitivity.RELATIVE) abstract val page: ConfigurableFileCollection
    @get:OutputDirectory abstract val out: DirectoryProperty
    @get:Inject abstract val files: FileSystemOperations

    @TaskAction fun take() { files.sync { from(page.asFileTree) { into("page") }; into(out) } }
}

val root = file("../..")
val takePage = tasks.register<TakePage>("takePage") {
    page.from(fileTree(root) { include("index.html", "app.css", "theme.js", "version.js", "icon.svg", "manifest.webmanifest", "icons/*.png", "fonts/*", "vendor/*", "book/*.js", "ui/*.js") })
}
androidComponents { onVariants { it.sources.assets?.addGeneratedSourceDirectory(takePage, TakePage::out) } }
