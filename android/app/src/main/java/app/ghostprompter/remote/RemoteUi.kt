package app.ghostprompter.remote

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Subject
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

private val LocalCooldown = compositionLocalOf { 0f }

@Composable
fun RemoteApp(vm: RemoteViewModel, onScan: () -> Unit) {
    val conn by vm.conn.collectAsStateWithLifecycle()
    val status by vm.status.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val fine by vm.fineSteps.collectAsStateWithLifecycle()
    val ping by vm.pingStats.collectAsStateWithLifecycle()
    var showLog by rememberSaveable { mutableStateOf(false) }
    var welcome by rememberSaveable { mutableStateOf(true) }
    val snackbar = remember { SnackbarHostState() }
    LaunchedEffect(message) {
        message?.let {
            snackbar.showSnackbar(it)
            vm.clearMessage()
        }
    }
    val uri = LocalUriHandler.current
    val star: () -> Unit = {
        try {
            uri.openUri(REPO_URL)
        } catch (_: Exception) {
            vm.showMessage("Couldn't open GitHub. The project is at $REPO_URL")
        }
    }
    Scaffold(snackbarHost = {
        SnackbarHost(snackbar) { data ->
            Snackbar(shape = RectangleShape, containerColor = Ink, contentColor = Color.White) {
                Text(data.visuals.message)
            }
        }
    }) { padding ->
        Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.TopCenter) {
            val current = conn
            when {
                welcome -> Splash(current, star) { welcome = false }
                showLog -> {
                    BackHandler { showLog = false }
                    LatencyScreen(vm) { showLog = false }
                }
                current is Conn.Connected -> RemoteScreen(current.name, status, fine, ping, vm, onScan, star) { showLog = true }
                else -> ConnectScreen(current, vm.pairedName, onScan, vm::retry, vm::forget, star) { showLog = true }
            }
        }
    }
}

@Composable
private fun Header(onLog: () -> Unit, onMenu: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Image(painterResource(R.drawable.ghost), null, Modifier.size(44.dp))
        Spacer(Modifier.width(12.dp))
        Text("Ghost Remote", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
        Action("Latency Log", onLog, icon = Icons.Outlined.Timeline, iconOnly = true, plain = true)
        Action("More Options", onMenu, icon = Icons.Outlined.MoreVert, iconOnly = true, plain = true)
    }
}

@Composable
private fun Options(onDismiss: () -> Unit, onStar: () -> Unit, onScan: (() -> Unit)? = null, onForget: (() -> Unit)? = null) {
    Dialog(onDismissRequest = onDismiss) {
        Column(Modifier.background(Color.White).verticalScroll(rememberScrollState()).padding(24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Ghost Remote", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
                Action("Close", onDismiss, icon = Icons.Outlined.Close, iconOnly = true, plain = true)
            }
            Text("Made by $AUTHOR", color = Muted)
            Spacer(Modifier.height(16.dp))
            if (onScan != null) Action("Pair Another PC", { onDismiss(); onScan() })
            if (onForget != null) Action("Forget This PC", { onDismiss(); onForget() }, danger = true)
            Action("Star On GitHub", onStar, icon = Icons.Outlined.Star, iconTint = StarGold)
        }
    }
}

@Composable
private fun ConnectScreen(conn: Conn, pairedName: String?, onScan: () -> Unit, onRetry: () -> Unit, onForget: () -> Unit, onStar: () -> Unit, onLog: () -> Unit) {
    var menu by rememberSaveable { mutableStateOf(false) }
    if (menu) Options({ menu = false }, onStar)
    Column(Modifier.widthIn(max = 520.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)) {
        Header(onLog) { menu = true }
        Spacer(Modifier.height(40.dp))
        Text("Connect Your PC", style = MaterialTheme.typography.headlineLarge)
        Spacer(Modifier.height(16.dp))
        ConnectionState(conn)
        Spacer(Modifier.height(32.dp))
        if (conn is Conn.Problem) {
            Text(conn.message)
            Spacer(Modifier.height(24.dp))
        }
        val steps = listOf(
            "Connect your phone and PC to the same Wi-Fi.",
            "On your PC, open Settings, then Remote.",
            "Enable Phone Remote to show the QR code.",
            "Scan the code with this phone.",
        )
        steps.forEachIndexed { index, text ->
            val last = index == steps.lastIndex
            Text(text, Modifier.fillMaxWidth().drawBehind {
                val y = 12.dp.toPx()
                drawLine(Blue, Offset(6.dp.toPx(), if (index == 0) y else 0f),
                    Offset(6.dp.toPx(), if (last) y else size.height), 2.dp.toPx())
                drawRect(if (last) Blue else Ink, Offset(0f, 6.dp.toPx()), Size(12.dp.toPx(), 12.dp.toPx()))
            }.padding(start = 28.dp, bottom = 24.dp), style = MaterialTheme.typography.bodyLarge)
        }
        Spacer(Modifier.weight(1f))
        Action("Scan QR Code", onScan, primary = true, icon = Icons.Outlined.QrCodeScanner)
        if (pairedName != null && conn !is Conn.NotPaired) {
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (conn is Conn.Problem) Action("Try Again", onRetry, Modifier.weight(1f))
                Action("Forget PC", onForget, Modifier.weight(1f), danger = true)
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun RemoteScreen(pcName: String, s: PrompterStatus, fine: Boolean, ping: Stats?, vm: RemoteViewModel, onScan: () -> Unit, onStar: () -> Unit, onLog: () -> Unit) {
    val until by vm.cooldownUntil.collectAsStateWithLifecycle()
    var remaining by remember { mutableFloatStateOf(0f) }
    val context = LocalContext.current
    LaunchedEffect(until) {
        if (Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f) {
            remaining = 1f
            delay((until - SystemClock.elapsedRealtime()).coerceAtLeast(0L))
            remaining = 0f
            return@LaunchedEffect
        }
        do {
            remaining = ((until - SystemClock.elapsedRealtime()).toFloat() / CONTROL_COOLDOWN_MS).coerceIn(0f, 1f)
            if (remaining > 0f) withFrameNanos { }
        } while (remaining > 0f)
    }
    var position by rememberSaveable { mutableStateOf(false) }
    var menu by rememberSaveable { mutableStateOf(false) }
    if (menu) Options({ menu = false }, onStar, onScan, vm::forget)
    val readScroll = rememberScrollState()
    val positionScroll = rememberScrollState()
    Column(Modifier.widthIn(max = 560.dp).fillMaxSize()) {
        Column(Modifier.weight(1f).verticalScroll(if (position) positionScroll else readScroll).padding(horizontal = 20.dp)) {
            Header(onLog) { menu = true }
            Row(Modifier.padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Pill("Connected", Good)
                Spacer(Modifier.width(12.dp))
                Text(pcName + (ping?.let { " · ${it.last} ms" } ?: ""), Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = Muted)
            }
            Spacer(Modifier.height(20.dp))
            CompositionLocalProvider(LocalCooldown provides remaining) {
                if (position) WindowControls(s.clickThrough, fine, vm) else ReadingControls(s, vm)
            }
            Spacer(Modifier.height(24.dp))
        }
        Row(Modifier.fillMaxWidth()) {
            listOf("Read", "Position").forEachIndexed { i, title ->
                val selected = position == (i == 1)
                val tint = if (selected) Blue else Muted
                Column(
                    Modifier.weight(1f).height(64.dp).background(if (selected) Wash else Control)
                        .drawBehind { if (selected) drawRect(Blue, size = Size(size.width, 3.dp.toPx())) }
                        .focusOutline().selectable(selected, role = Role.Tab) { position = i == 1 },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Icon(if (i == 1) Icons.Outlined.CenterFocusStrong else Icons.AutoMirrored.Outlined.Subject, null, tint = tint)
                    Text(title, style = MaterialTheme.typography.labelLarge, color = tint)
                }
            }
        }
    }
}

@Composable
private fun ReadingControls(s: PrompterStatus, vm: RemoteViewModel) {
    val running = s.playing || s.counting > 0
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text("Playback", Modifier.weight(1f), style = MaterialTheme.typography.headlineMedium)
        when {
            s.counting > 0 -> Pill("Start In ${s.counting}", Waiting)
            s.playing -> Pill("Scrolling", Good)
            else -> Pill("Paused", Muted)
        }
    }
    if (!s.visible) {
        Spacer(Modifier.height(8.dp))
        Pill("Hidden On PC", Waiting)
    }
    Spacer(Modifier.height(16.dp))
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(clock(s.elapsed), style = MaterialTheme.typography.displaySmall, color = Blue)
        if (s.remaining >= 0) {
            Spacer(Modifier.width(12.dp))
            Text("/ ${clock(s.elapsed + s.remaining)} · ${(s.progress * 100).roundToInt()}%", style = MaterialTheme.typography.titleMedium, color = Muted)
        }
    }
    ControlSlider("Scroll Position", s.progress, 0f..1f, 120, vm::seek)
    Action(if (running) "Pause" else "Play", vm::playPause, primary = true, icon = if (running) Icons.Outlined.Pause else Icons.Outlined.PlayArrow)
    Spacer(Modifier.height(8.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Action("Back", vm::backLine, Modifier.weight(1f), icon = Icons.Outlined.KeyboardArrowUp)
        Action("Next", vm::forwardLine, Modifier.weight(1f), icon = Icons.Outlined.KeyboardArrowDown)
    }
    Spacer(Modifier.height(8.dp))
    Action("Stop And Rewind", vm::stop, icon = Icons.Outlined.SkipPrevious)
    Spacer(Modifier.height(32.dp))
    var pace by remember { mutableStateOf<Int?>(null) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text("Reading Pace", Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
        Text("${pace ?: s.speed}", style = MaterialTheme.typography.headlineMedium, color = Blue)
    }
    Spacer(Modifier.height(8.dp))
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Action("Slower", { vm.adjustSpeed(-1) }, icon = Icons.Outlined.Remove, iconOnly = true)
        Box(Modifier.weight(1f)) {
            ControlSlider("Speed", s.speed.toFloat(), 1f..100f, 80, { vm.setSpeed(it.roundToInt()) }) { pace = it?.roundToInt() }
        }
        Action("Faster", { vm.adjustSpeed(1) }, icon = Icons.Outlined.Add, iconOnly = true)
    }
    Spacer(Modifier.height(32.dp))
    Text("Scroll Mode", style = MaterialTheme.typography.titleLarge)
    Spacer(Modifier.height(12.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf("manual" to "Fixed", "voice" to "Voice", "follow" to "Follow").forEach { (mode, title) ->
            Action(title, { vm.setMode(mode) }, Modifier.weight(1f), selected = s.mode == mode)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ControlSlider(label: String, value: Float, range: ClosedFloatingPointRange<Float>, interval: Long, send: (Float) -> Unit, preview: (Float?) -> Unit = {}) {
    var dragging by remember { mutableStateOf<Float?>(null) }
    var lastSent by remember { mutableLongStateOf(0L) }
    val shown = dragging ?: value
    val enabled = LocalCooldown.current == 0f
    Slider(
        enabled = enabled,
        value = shown,
        valueRange = range,
        onValueChange = {
            dragging = it
            preview(it)
            val now = SystemClock.uptimeMillis()
            if (now - lastSent > interval) {
                lastSent = now
                send(it)
            }
        },
        onValueChangeFinished = {
            dragging?.let(send)
            dragging = null
            preview(null)
        },
        thumb = { Box(Modifier.size(16.dp, 24.dp).background(if (enabled) Ink else Muted)) },
        track = {
            val fraction = ((shown - range.start) / (range.endInclusive - range.start)).coerceIn(0f, 1f)
            Box(Modifier.fillMaxWidth().height(6.dp).background(Control)) {
                Box(Modifier.fillMaxWidth(fraction).height(6.dp).background(if (enabled) Blue else Muted))
            }
        },
        modifier = Modifier.fillMaxWidth().focusOutline().semantics { contentDescription = label },
    )
}

// Left and right refer to the physical PC display, including in right-to-left locales.
@Suppress("DEPRECATION")
@Composable
private fun WindowControls(clickThrough: Boolean, fine: Boolean, vm: RemoteViewModel) {
    val move = if (fine) 4 else 24
    val grow = if (fine) 8 else 40
    Text("Prompter Position", style = MaterialTheme.typography.headlineMedium)
    Spacer(Modifier.height(16.dp))
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Action("Move Up", { vm.move(0, -move) }, icon = Icons.Outlined.KeyboardArrowUp, iconOnly = true)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Action("Move Left", { vm.move(-move, 0) }, icon = Icons.Outlined.KeyboardArrowLeft, iconOnly = true)
            Action("Top Centre", vm::centre, icon = Icons.Outlined.VerticalAlignTop, iconOnly = true)
            Action("Move Right", { vm.move(move, 0) }, icon = Icons.Outlined.KeyboardArrowRight, iconOnly = true)
        }
        Action("Move Down", { vm.move(0, move) }, icon = Icons.Outlined.KeyboardArrowDown, iconOnly = true)
    }
    Spacer(Modifier.height(16.dp))
    Action("Reset To Screen Centre", vm::middle, primary = true, icon = Icons.Outlined.CenterFocusStrong)
    Spacer(Modifier.height(32.dp))
    Text("Window Size", style = MaterialTheme.typography.titleLarge)
    Spacer(Modifier.height(12.dp))
    SizeRow("Width", { vm.resize(-grow, 0) }, { vm.resize(grow, 0) })
    SizeRow("Height", { vm.resize(0, -grow) }, { vm.resize(0, grow) })
    Spacer(Modifier.height(24.dp))
    ToggleRow("Fine Adjustment", fine, vm::setFineSteps)
    ToggleRow("Click Through", clickThrough, vm::setClickThrough)
}

@Composable
private fun SizeRow(label: String, smaller: () -> Unit, bigger: () -> Unit) {
    Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
        Action("Decrease $label", smaller, icon = Icons.Outlined.Remove, iconOnly = true)
        Spacer(Modifier.width(8.dp))
        Action("Increase $label", bigger, icon = Icons.Outlined.Add, iconOnly = true)
    }
}

@Composable
private fun ToggleRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
        Action(if (checked) "On" else "Off", { onChange(!checked) }, Modifier.width(104.dp), selected = checked)
    }
}

@Composable
private fun LatencyScreen(vm: RemoteViewModel, onBack: () -> Unit) {
    val log by vm.log.collectAsStateWithLifecycle()
    val ping by vm.pingStats.collectAsStateWithLifecycle()
    val cmds by vm.cmdStats.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val time = remember { SimpleDateFormat("HH:mm:ss.SSS", Locale.US) }
    LazyColumn(Modifier.widthIn(max = 560.dp).fillMaxSize(), contentPadding = PaddingValues(20.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Action("Back", onBack, icon = Icons.AutoMirrored.Outlined.ArrowBack, iconOnly = true, plain = true)
                Spacer(Modifier.width(16.dp))
                Text("Latency Log", style = MaterialTheme.typography.headlineMedium)
            }
            StatsRow("Network Ping", ping)
            StatsRow("Controls", cmds)
            Spacer(Modifier.height(32.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Action("Copy Log", {
                    val text = logText(log, ping, cmds, time)
                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    cm.setPrimaryClip(ClipData.newPlainText("Ghost Remote latency log", text))
                    vm.showMessage("Log copied")
                }, Modifier.weight(1f), primary = true, enabled = log.isNotEmpty())
                Action("Clear", vm::clearLog, Modifier.weight(1f), enabled = log.isNotEmpty() || ping != null)
            }
            Spacer(Modifier.height(32.dp))
            if (log.isEmpty()) Text("No activity yet.", color = Muted)
        }
        items(log) { e ->
            Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(time.format(Date(e.at)), style = MaterialTheme.typography.bodySmall, fontFamily = FontFamily.Monospace, color = Muted)
                Text(e.what, Modifier.weight(1f).padding(horizontal = 8.dp), style = MaterialTheme.typography.bodyMedium)
                if (e.failed) Pill("Failed", MaterialTheme.colorScheme.error)
                else if (e.ms != null) Text("${e.ms} ms", style = MaterialTheme.typography.titleSmall)
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
    }
}

@Composable
private fun StatsRow(title: String, st: Stats?) {
    Spacer(Modifier.height(32.dp))
    Text(title, style = MaterialTheme.typography.titleLarge)
    Spacer(Modifier.height(8.dp))
    if (st == null) {
        Text("No measurements yet.", color = Muted)
        return
    }
    Row {
        listOf("Last" to st.last, "Average" to st.avg, "Best" to st.min, "95%" to st.p95, "Worst" to st.max).forEach { (label, ms) ->
            Column(Modifier.weight(1f)) {
                Text("$ms", style = MaterialTheme.typography.titleMedium, color = Blue)
                Text("$label ms", style = MaterialTheme.typography.bodySmall, color = Muted)
            }
        }
    }
}

@Composable
private fun Modifier.focusOutline(): Modifier {
    var focused by remember { mutableStateOf(false) }
    return onFocusChanged { focused = it.isFocused }
        .then(if (focused) Modifier.border(2.dp, Ink) else Modifier)
}

@Composable
fun Action(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    primary: Boolean = false,
    icon: ImageVector? = null,
    iconOnly: Boolean = false,
    selected: Boolean? = null,
    enabled: Boolean = true,
    /** Just the icon, no square behind it: for close, back and menu buttons, like on the desktop. */
    plain: Boolean = false,
    /** Red, for actions that undo something. */
    danger: Boolean = false,
    /** A colour for the icon alone, such as the gold GitHub star. */
    iconTint: Color? = null,
) {
    val remaining = LocalCooldown.current
    val active = enabled && remaining == 0f
    val fill = when {
        plain -> Color.Transparent
        !active -> Control
        danger -> Danger
        primary || selected == true -> Blue
        else -> Control
    }
    val tint = when {
        !active -> Muted
        plain -> Ink
        danger || primary || selected == true -> Color.White
        else -> Ink
    }
    val control = if (selected == null) Modifier.clickable(enabled = active, role = Role.Button, onClick = onClick)
        else Modifier.selectable(selected, enabled = active, role = Role.RadioButton, onClick = onClick)
    Row(
        modifier.then(if (iconOnly) Modifier.width(48.dp) else Modifier.fillMaxWidth())
            .height(48.dp).background(fill).drawBehind {
                if (remaining > 0f) drawRect(Muted, Offset(0f, size.height - 3.dp.toPx()), Size(size.width * remaining, 3.dp.toPx()))
            }.focusOutline().then(control),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) Icon(icon, if (iconOnly) label else null, Modifier.size(if (plain) 26.dp else 22.dp), tint = if (active) iconTint ?: tint else tint)
        if (!iconOnly) {
            if (icon != null) Spacer(Modifier.width(8.dp))
            Text(label, color = tint, style = MaterialTheme.typography.labelLarge, maxLines = 1, softWrap = false)
        }
    }
}

@Composable
fun Pill(label: String, fill: Color) {
    Row(Modifier.width(128.dp).height(32.dp).background(fill, CircleShape),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
        Box(Modifier.size(7.dp).background(Color.White, CircleShape))
        Spacer(Modifier.width(8.dp))
        Text(label, style = MaterialTheme.typography.labelMedium, color = Color.White, maxLines = 1)
    }
}

private fun logText(log: List<LogEntry>, ping: Stats?, cmds: Stats?, time: SimpleDateFormat): String = buildString {
    fun stats(name: String, st: Stats?) {
        if (st == null) appendLine("$name: no measurements")
        else appendLine("$name (last ${st.count}): avg ${st.avg} ms, best ${st.min} ms, 95% ${st.p95} ms, worst ${st.max} ms")
    }
    appendLine("Ghost Remote latency log")
    stats("Network ping", ping)
    stats("Controls", cmds)
    appendLine()
    for (e in log.reversed()) {
        val result = e.ms?.let { "$it ms" } ?: if (e.failed) "failed" else ""
        appendLine("${time.format(Date(e.at))}  ${e.what}  $result".trimEnd())
    }
}

private fun clock(seconds: Double): String {
    if (!seconds.isFinite()) return "--:--"
    val s = seconds.coerceAtLeast(0.0).roundToInt()
    return "%d:%02d".format(s / 60, s % 60)
}
