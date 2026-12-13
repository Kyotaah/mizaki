package com.mizaki.app.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizType

/** The big bold page title (.large-title). */
@Composable
fun PageHeader(title: String, modifier: Modifier = Modifier, caption: String? = null, subtitle: String? = null) {
    val c = Miz.colors
    Column(modifier.fillMaxWidth().padding(top = 6.dp, bottom = 24.dp)) {
        if (caption != null) Text(caption, style = MizType.sub, color = c.muted, modifier = Modifier.padding(bottom = 2.dp))
        Text(title, style = MizType.large, color = c.label, modifier = Modifier.semantics { heading() })
        if (subtitle != null) Text(subtitle, style = MizType.body, color = c.muted, modifier = Modifier.padding(top = 6.dp))
    }
}
