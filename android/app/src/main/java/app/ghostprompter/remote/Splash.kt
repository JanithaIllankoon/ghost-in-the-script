package app.ghostprompter.remote

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp

const val AUTHOR = "Janitha Illankoon"
const val REPO_URL = "https://github.com/JanithaIllankoon/ghost-in-the-script"

@Composable
fun ConnectionState(conn: Conn) {
    val name = when (conn) {
        is Conn.Connected -> conn.name
        is Conn.Connecting -> conn.name
        is Conn.Problem -> conn.name
        else -> null
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        when (conn) {
            is Conn.Connecting -> Pill("Connecting", Waiting)
            is Conn.Connected -> Pill("Connected", Good)
            is Conn.Problem -> if (conn.retrying) Pill("Retrying", Waiting) else Pill("Offline", MaterialTheme.colorScheme.error)
            else -> Pill("Not Paired", Muted)
        }
        if (name != null) Text(name, Modifier.padding(start = 12.dp), color = Muted, style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
fun Splash(conn: Conn, onStar: () -> Unit, onContinue: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.fillMaxWidth().background(Ink).padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
            Image(painterResource(R.drawable.ghost), null, Modifier.size(144.dp))
        }
        Column(Modifier.widthIn(max = 520.dp).fillMaxWidth().padding(24.dp)) {
            Text("Ghost Remote", style = MaterialTheme.typography.displaySmall)
            Spacer(Modifier.height(8.dp))
            Text("Control Ghost In The Script on your PC from your phone.", color = Muted)
            Spacer(Modifier.height(24.dp))
            ConnectionState(conn)
        }
        Spacer(Modifier.weight(1f))
        Column(Modifier.widthIn(max = 520.dp).fillMaxWidth().padding(24.dp)) {
            Text("Made by $AUTHOR", style = MaterialTheme.typography.titleMedium)
            Text("A star on GitHub helps other presenters find the app.", style = MaterialTheme.typography.bodyMedium, color = Muted)
            Spacer(Modifier.height(16.dp))
            Action("Continue", onContinue, primary = true)
            Spacer(Modifier.height(8.dp))
            Action("Star On GitHub", onStar, icon = Icons.Outlined.Star, iconTint = StarGold)
        }
    }
}
