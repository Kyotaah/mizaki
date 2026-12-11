package com.mizaki.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mizaki.app.ui.theme.Miz

enum class IconKind { Home, Sliders }

/** Custom drawn line icons (no emoji, no icon font). Decorative unless a description is passed. */
@Composable
fun MizIcon(kind: IconKind, tint: Color, modifier: Modifier = Modifier, description: String? = null) {
    val a11y = if (description != null) Modifier.semantics { contentDescription = description } else Modifier
    Canvas(modifier.size(24.dp).then(a11y)) {
        val s = size.width / 24f
        val stroke = Stroke(width = 1.8f * s, cap = StrokeCap.Round, join = StrokeJoin.Round)
        when (kind) {
            IconKind.Home -> {
                val p = Path().apply {
                    moveTo(4f * s, 10.5f * s); lineTo(12f * s, 4f * s); lineTo(20f * s, 10.5f * s)
                    lineTo(20f * s, 19.5f * s); lineTo(14.5f * s, 19.5f * s); lineTo(14.5f * s, 14f * s)
                    lineTo(9.5f * s, 14f * s); lineTo(9.5f * s, 19.5f * s); lineTo(4f * s, 19.5f * s); close()
                }
                drawPath(p, tint, style = stroke)
            }
            IconKind.Sliders -> {
                val rows = listOf(7f to 15f, 12f to 9f, 17f to 13f)
                for ((y, knob) in rows) {
                    drawLine(tint, Offset(4f * s, y * s), Offset(20f * s, y * s), strokeWidth = 1.8f * s, cap = StrokeCap.Round)
                    drawCircle(Color.Transparent, radius = 2.6f * s, center = Offset(knob * s, y * s))
                    drawCircle(tint, radius = 2.6f * s, center = Offset(knob * s, y * s), style = stroke)
                }
            }
        }
    }
}

@Composable
fun MizButton(
    text: String, onClick: () -> Unit, modifier: Modifier = Modifier,
    enabled: Boolean = true, busy: Boolean = false, quiet: Boolean = false,
) {
    val c = Miz.colors
    val active = enabled && !busy
    val bg = if (quiet) c.fill else if (active) c.accent else c.fill
    val fg = if (quiet) c.label else if (active) c.onAccent else c.muted
    Box(
        modifier
            .heightIn(min = 52.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(bg)
            .clickable(enabled = active, role = Role.Button, onClick = onClick)
            .padding(horizontal = 20.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = fg, strokeWidth = 2.dp)
        else Text(text, color = fg, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
    }
}

@Composable
fun MizField(
    value: String, onChange: (String) -> Unit, label: String, modifier: Modifier = Modifier,
    password: Boolean = false, keyboard: KeyboardType = KeyboardType.Text, enabled: Boolean = true,
    supporting: String? = null,
) {
    val c = Miz.colors
    OutlinedTextField(
        value = value, onValueChange = onChange, label = { Text(label) },
        modifier = modifier.fillMaxWidth(), enabled = enabled, singleLine = true,
        visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(keyboardType = if (password) KeyboardType.Password else keyboard),
        supportingText = supporting?.let { { Text(it) } },
        shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = c.accent, unfocusedBorderColor = c.line,
            focusedLabelColor = c.accent, unfocusedLabelColor = c.muted,
            focusedTextColor = c.label, unfocusedTextColor = c.label, cursorColor = c.accent,
            focusedContainerColor = c.panel, unfocusedContainerColor = c.panel,
        ),
    )
}

@Composable
fun Card(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val c = Miz.colors
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(c.panel)
            .border(BorderStroke(0.5.dp, c.line), RoundedCornerShape(20.dp)).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) { content() }
}

@Composable
fun Avatar(name: String, modifier: Modifier = Modifier, size: Int = 72) {
    val c = Miz.colors
    Box(
        modifier.size(size.dp).clip(CircleShape).background(c.accent),
        contentAlignment = Alignment.Center,
    ) {
        Text(name.firstOrNull()?.uppercase() ?: "?", color = c.onAccent, fontSize = (size * 0.4f).sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
fun Chip(text: String, selected: Boolean, onClick: () -> Unit) {
    val c = Miz.colors
    Box(
        Modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(12.dp))
            .background(if (selected) c.accent else c.fill)
            .clickable(role = Role.RadioButton, onClick = onClick).padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, color = if (selected) c.onAccent else c.label, fontWeight = FontWeight.Medium) }
}

@Composable
fun SectionTitle(text: String) {
    Text(text, color = Miz.colors.muted, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(start = 4.dp, top = 8.dp))
}

@Composable
fun Row2(content: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) { content() }
}
