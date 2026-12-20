package app.ghostprompter.remote

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val Ink = Color(0xFF101A32)
val Blue = Color(0xFF204FDA)
val Wash = Color(0xFFDBE5FF)
// Same as the desktop app: a shade darker than before, so buttons stand out on white.
val Control = Color(0xFFE1E6EF)
val Muted = Color(0xFF526078)
val Good = Color(0xFF116746)
val Waiting = Color(0xFF904A09)
/** Actions that undo something, like forgetting the paired PC. */
val Danger = Color(0xFFB32632)
/** The GitHub star, dark yellow like on the desktop. */
val StarGold = Color(0xFFC8960C)

private val Light = lightColorScheme(
    primary = Blue,
    onPrimary = Color.White,
    primaryContainer = Wash,
    onPrimaryContainer = Blue,
    background = Color.White,
    onBackground = Ink,
    surface = Color.White,
    onSurface = Ink,
    surfaceVariant = Control,
    onSurfaceVariant = Muted,
    outlineVariant = Color(0xFFD8DFEB),
    error = Color(0xFFB32632),
)

private val DmSans = FontFamily(
    Font(R.font.dm_sans_regular),
    Font(R.font.dm_sans_bold, FontWeight.Bold),
    Font(R.font.dm_sans_extrabold, FontWeight.ExtraBold),
)

private fun type(size: Int, height: Int, weight: FontWeight = FontWeight.Normal) = TextStyle(
    fontFamily = DmSans,
    fontFeatureSettings = "tnum",
    fontWeight = weight,
    fontSize = size.sp,
    lineHeight = height.sp,
)

private val Type = Typography(
    displaySmall = type(44, 50, FontWeight.ExtraBold).copy(letterSpacing = (-2).sp),
    headlineLarge = type(38, 42, FontWeight.ExtraBold).copy(letterSpacing = (-1.6).sp),
    headlineMedium = type(28, 34, FontWeight.ExtraBold),
    headlineSmall = type(24, 30, FontWeight.Bold),
    titleLarge = type(22, 28, FontWeight.Bold),
    titleMedium = type(17, 24, FontWeight.Bold),
    titleSmall = type(14, 20, FontWeight.Bold),
    bodyLarge = type(16, 24),
    bodyMedium = type(14, 21),
    bodySmall = type(12, 18),
    labelLarge = type(14, 20, FontWeight.Bold),
    labelMedium = type(12, 16, FontWeight.Bold),
    labelSmall = type(12, 16, FontWeight.Bold),
)

@Composable
fun GhostTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = Light, typography = Type, content = content)
}
