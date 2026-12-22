# 不重新发版，也能换 App 图标：Android activity-alias 动态切换桌面图标全解析

> **摘要**：节日图标、会员主题、活动皮肤……不想重新提审发版，能不能让 App 图标“热切换”？可以。核心就是 `activity-alias` + `PackageManager.setComponentEnabledSetting()`。本文从原理到代码，再到几个容易踩的坑，一次讲清楚。

**备选标题：**

- 一个 App，多套图标：activity-alias 动态换图标实战
- 换图标不用重新打包？聊聊 Android 的动态桌面图标方案

---

## 一、为什么需要动态换图标？

运营同学经常会提这类需求：

- 春节、双十一换一套节日图标；
- 会员用户显示专属图标；
- 不同渠道、不同活动展示不同入口；
- 灰度测试新图标效果。

如果每次都改 Manifest、重新打包、提审发版，周期太长，也不够灵活。

Android 其实早就给了我们一个官方机制：**`<activity-alias>`**。配合 `PackageManager`，就能在运行时动态切换桌面图标。

---

## 二、activity-alias 到底是什么？

一句话：**给真实 Activity 开一扇“侧门”。**

它本质上是一个“别名入口”，有自己独立的 `ComponentName`，也可以拥有自己的 `icon`、`label`、`intent-filter` 和 `enabled` 状态。

当用户通过别名启动时，系统最终实例化并运行的仍然是 `targetActivity` 指向的真实 Activity。

几个关键点：

1. **别名和真实 Activity 是两个独立组件**，各自有独立的 `ComponentName`。
2. **启用别名不会隐藏真实 Activity**，真实 Activity 依然存在，能否被外部直接启动取决于它自己的 `exported`。
3. **别名可以有自己的桌面图标和名称**，这正是动态换图标的基础。
4. **别名必须和真实 Activity 在同一个应用内**，且真实 Activity 要声明在别名之前。

你可以把它理解成：同一个房间，开了好几扇门。每扇门可以挂不同的门牌，但推门进去，都是同一个房间。

---

## 三、核心原理：enabled 可以运行时修改

虽然 `android:enabled` 是在 Manifest 里静态声明的，但它只是**初始值**。

运行时可以通过 `PackageManager.setComponentEnabledSetting()` 覆盖它：

```kotlin
fun setAliasEnabled(context: Context, aliasName: String, enabled: Boolean) {
    val componentName = ComponentName(context, aliasName)
    val newState = if (enabled) {
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED
    } else {
        PackageManager.COMPONENT_ENABLED_STATE_DISABLED
    }

    context.packageManager.setComponentEnabledSetting(
        componentName,
        newState,
        PackageManager.DONT_KILL_APP
    )
}
```

第三个参数非常关键：**`PackageManager.DONT_KILL_APP`**。

如果不传这个标志，系统在组件状态变化时可能会杀掉并重启当前 App 进程，用户体验会非常割裂。加上 `DONT_KILL_APP`，大多数情况下可以做到“无感切换”。

---

## 四、Manifest 怎么配？

假设我们有两个图标：默认图标和节日图标。

```xml
<application
    android:name=".MyApplication"
    android:icon="@mipmap/ic_launcher"
    android:label="@string/app_name">

    <!-- 真实 Activity：不挂 LAUNCHER，负责实际业务 -->
    <activity
        android:name=".MainActivity"
        android:exported="false" />

    <!-- 默认图标别名：默认启用 -->
    <activity-alias
        android:name=".LauncherDefault"
        android:targetActivity=".MainActivity"
        android:enabled="true"
        android:exported="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name">
        <intent-filter>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent-filter>
    </activity-alias>

    <!-- 节日图标别名：默认禁用 -->
    <activity-alias
        android:name=".LauncherFestival"
        android:targetActivity=".MainActivity"
        android:enabled="false"
        android:exported="true"
        android:icon="@mipmap/ic_launcher_festival"
        android:label="@string/app_name">
        <intent-filter>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent-filter>
    </activity-alias>

</application>
```

几个配置要点：

- 真实 `MainActivity` 不需要声明 `MAIN + LAUNCHER`，否则桌面会出现两个入口。
- 每个别名都要**独立声明** `intent-filter`，别名的 Intent Filter 不会从真实 Activity 继承。
- 从 Android 12 开始，带 `intent-filter` 的组件必须显式声明 `android:exported`。
- 默认只启用一个别名，其余设为 `false`。
- 真实 Activity 如果只供内部启动，可以设为 `exported="false"`；别名需要被桌面启动，所以设为 `true`。

---

## 五、可复制的完整切换代码

下面这段代码同时兼容 Android 13 及以上和低版本：

```kotlin
object AppIconSwitcher {
    private const val PREFS_NAME = "app_icon_prefs"
    private const val KEY_CURRENT_ALIAS = "current_alias"

    private val allAliases = listOf(
        "com.example.app.LauncherDefault",
        "com.example.app.LauncherFestival"
    )

    fun switchTo(context: Context, targetAlias: String) {
        require(targetAlias in allAliases) { "未知的别名: $targetAlias" }

        val pm = context.packageManager
        val target = ComponentName(context, targetAlias)
        val others = allAliases
            .filter { it != targetAlias }
            .map { ComponentName(context, it) }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // Android 13+：一次原子提交，避免出现双图标或无图标的中间态
            val settings = buildList {
                add(PackageManager.ComponentEnabledSetting(
                    target,
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP
                ))
                others.forEach {
                    add(PackageManager.ComponentEnabledSetting(
                        it,
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP
                    ))
                }
            }
            pm.setComponentEnabledSettings(settings)
        } else {
            // 低版本：先启用新别名，再禁用旧别名，避免中途没有桌面入口
            pm.setComponentEnabledSetting(
                target,
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP
            )
            others.forEach {
                pm.setComponentEnabledSetting(
                    it,
                    PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                    PackageManager.DONT_KILL_APP
                )
            }
        }

        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_CURRENT_ALIAS, targetAlias)
            .apply()
    }
}
```

调用方式：

```kotlin
AppIconSwitcher.switchTo(context, "com.example.app.LauncherFestival")
```

建议把当前选择持久化到 `SharedPreferences` 或 DataStore，App 启动时做一次状态核对，避免 Manifest 默认值和用户选择不一致。

---

## 六、六个容易踩的坑

### 1. 忘记加 DONT_KILL_APP

前面提过，切换组件状态时尽量带上：

```kotlin
PackageManager.DONT_KILL_APP
```

否则系统可能直接杀掉并重启当前进程，用户正在填的表单、正在看的页面都可能丢失。

### 2. “禁用真实 Activity，别名就一定失效”？不一定

这是网上很常见的一个说法，但从原生 AOSP 的实现看，**别名的 `enabled` 状态是独立校验的，并不会自动继承或级联真实 Activity 的 `enabled`**。别名解析和启动链路校验的是别名自身是否启用，不会因为 target Activity 被设为 `enabled="false"` 就必然拦截。

不过，**强烈不建议通过禁用真实 Activity 来隐藏入口**：

- 直接通过真实 Activity 的 `ComponentName` 启动会失败；
- 已有任务栈、内部跳转、调试入口都可能受影响；
- 维护上容易把自己绕晕。

正确做法是：**真实 Activity 保持启用，只启用或禁用带 LAUNCHER 的别名。**

另外，如果是整个 `<application>` 被禁用，那所有组件都会失效，这是另一回事。

### 3. 属性继承别想当然

- `intent-filter` **不会继承**，别名必须自己声明。
- `exported`、`permission` 等属性不会从真实 Activity 继承，需要显式声明。
- `icon`、`label`、`launchMode`、`theme`、`process` 等不少属性，在别名没有覆盖时会从 target 继承。

为了避免不同版本和厂商 ROM 的行为差异，建议关键属性在别名上**显式写全**。

### 4. 必须保证“始终恰好一个”LAUNCHER 别名启用

- 全部禁用：桌面图标会消失，用户可能以为 App 被卸载了。
- 同时启用多个：桌面可能出现两个图标。

Android 13 及以上推荐使用 `setComponentEnabledSettings(List<ComponentEnabledSetting>)` 做原子批量更新；低版本只能逐个调用，建议先启用新别名、再禁用旧别名，避免中途出现“一个入口都没有”的空窗期。

### 5. 升级时别随便删除旧别名

只要某个别名曾经发布给用户，新版本 Manifest 里就尽量保留它。

如果用户当前启用的别名在新版本里被删掉了，桌面入口可能失效、残留或显示异常。发布前建议覆盖以下场景测试：

- 默认图标切到节日图标；
- 节日图标切回默认图标；
- 切换后杀进程重启；
- 切换后覆盖安装新版本；
- 切换后从最近任务、桌面图标分别进入。

### 6. 桌面刷新有延迟，别急着判断失败

组件状态变更后，系统会通知 Launcher 刷新，但不同厂商桌面有各自的缓存策略，图标刷新可能需要几百毫秒到几秒不等。

另外，通过别名启动后，在真实 Activity 中调用：

```kotlin
intent.component?.className
```

拿到的通常是**别名的类名**，而不是真实 Activity 的类名。如果业务逻辑强依赖类名判断，需要特别注意。

---

## 七、总结

`activity-alias` 不是黑科技，而是 Android 官方提供的“多入口”机制。

动态切换桌面图标的本质就是：

> **在 Manifest 里维护一组别名，运行时始终只启用其中一个。**

记住三句话就够了：

1. **只动别名，别动真实 Activity。**
2. **切换时带上 `DONT_KILL_APP`，Android 13+ 用批量原子 API。**
3. **升级保留历史别名，状态做好持久化和核对。**

你在项目里用过 `activity-alias` 换图标吗？有没有遇到桌面不刷新、更新后图标丢失之类的问题？欢迎在评论区聊聊。
