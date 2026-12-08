package com.mizaki.mochybridge

import android.Manifest
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.content.ContextCompat

class MainActivity : Activity() {
    private lateinit var connectionLabel: TextView
    private lateinit var playbackLabel: TextView
    private lateinit var trackTitle: TextView
    private lateinit var trackArtist: TextView
    private lateinit var detailLabel: TextView
    private lateinit var toggleButton: Button
    private var receiverRegistered = false

    private val stateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            refreshState()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(11, 12, 18)
        window.navigationBarColor = Color.rgb(11, 12, 18)
        buildScreen()
        refreshState()
    }

    override fun onStart() {
        super.onStart()
        if (!receiverRegistered) {
            ContextCompat.registerReceiver(
                this,
                stateReceiver,
                IntentFilter(MochyConnectionService.ACTION_STATE_CHANGED),
                ContextCompat.RECEIVER_NOT_EXPORTED
            )
            receiverRegistered = true
        }
        refreshState()
    }

    override fun onStop() {
        if (receiverRegistered) {
            unregisterReceiver(stateReceiver)
            receiverRegistered = false
        }
        super.onStop()
    }

    private fun buildScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(Color.rgb(11, 12, 18))
            clipToPadding = false
            setPadding(dp(20), dp(22), dp(20), dp(28))
        }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(8), 0, dp(16))
        }
        scroll.addView(content)
        setContentView(scroll)

        content.addView(text("MIZAKI", 13f, 0xFFA78BFA.toInt(), true))
        content.addView(text("Mochy Bridge", 30f, Color.WHITE, true).apply {
            setPadding(0, dp(6), 0, dp(5))
        })
        content.addView(text(
            "Keep your Mochy Music now-playing status available while music continues in the background.",
            15f,
            0xFFB7BAC8.toInt()
        ).apply {
            setPadding(0, 0, 0, dp(22))
        })

        val connectionCard = card()
        connectionCard.addView(text("CONNECTION", 11f, 0xFF9CA3B8.toInt(), true))
        connectionLabel = text("Not connected", 19f, Color.WHITE, true).apply {
            setPadding(0, dp(8), 0, dp(3))
        }
        connectionCard.addView(connectionLabel)
        detailLabel = text("Start the connection to look for Mochy Music.", 13f, 0xFFB7BAC8.toInt())
        connectionCard.addView(detailLabel)
        content.addView(connectionCard, spaced())

        val nowPlayingCard = card()
        nowPlayingCard.addView(text("NOW PLAYING", 11f, 0xFF9CA3B8.toInt(), true))
        playbackLabel = text("Waiting for Mochy", 13f, 0xFFA78BFA.toInt(), true).apply {
            setPadding(0, dp(12), 0, dp(4))
        }
        nowPlayingCard.addView(playbackLabel)
        trackTitle = text("Nothing playing yet", 21f, Color.WHITE, true).apply {
            setPadding(0, dp(3), 0, dp(3))
        }
        nowPlayingCard.addView(trackTitle)
        trackArtist = text("Open Mochy and start a song.", 14f, 0xFFB7BAC8.toInt())
        nowPlayingCard.addView(trackArtist)
        content.addView(nowPlayingCard, spaced())

        toggleButton = Button(this).apply {
            text = "Start background connection"
            isAllCaps = false
            textSize = 15f
            setTextColor(Color.WHITE)
            setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xFF7557D9.toInt()))
            setOnClickListener { onToggleConnection() }
        }
        content.addView(toggleButton, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(54)
        ).apply { topMargin = dp(6) })

        val privacyCard = card().apply {
            setPadding(dp(17), dp(16), dp(17), dp(16))
        }
        privacyCard.addView(text("Privacy in this alpha", 15f, Color.WHITE, true))
        privacyCard.addView(text(
            "This prototype reads playback details from Mochy's Media3 session on this phone. It does not read your Mochy login, Discord token, or private library, and it does not send track data to MIZAKI yet.",
            13f,
            0xFFB7BAC8.toInt()
        ).apply { setPadding(0, dp(8), 0, 0) })
        content.addView(privacyCard, spaced())

        content.addView(text(
            "Background monitoring stays on only while you enable it. A persistent Android notification is shown so you can stop it at any time.",
            12f,
            0xFF81879A.toInt()
        ).apply { setPadding(dp(2), dp(4), dp(2), 0) })
    }

    private fun onToggleConnection() {
        val enabled = getSharedPreferences(MochyConnectionService.PREFS_NAME, MODE_PRIVATE)
            .getBoolean(MochyConnectionService.KEY_ENABLED, false)

        if (enabled) {
            startService(Intent(this, MochyConnectionService::class.java).setAction(MochyConnectionService.ACTION_STOP))
            return
        }

        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATIONS)
            return
        }

        startConnectionService()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_NOTIFICATIONS) {
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
                startConnectionService()
            } else {
                detailLabel.text = "Allow notifications to keep the background connection visible and controllable."
            }
        }
    }

    private fun startConnectionService() {
        val intent = Intent(this, MochyConnectionService::class.java)
            .setAction(MochyConnectionService.ACTION_START)
        ContextCompat.startForegroundService(this, intent)
        detailLabel.text = "Connecting to Mochy's media session…"
        toggleButton.text = "Stop background connection"
    }

    private fun refreshState() {
        if (!::connectionLabel.isInitialized) return
        val prefs = getSharedPreferences(MochyConnectionService.PREFS_NAME, MODE_PRIVATE)
        val enabled = prefs.getBoolean(MochyConnectionService.KEY_ENABLED, false)
        connectionLabel.text = prefs.getString(MochyConnectionService.KEY_CONNECTION, null)
            ?: if (enabled) "Connecting…" else "Not connected"
        playbackLabel.text = prefs.getString(MochyConnectionService.KEY_PLAYBACK, null) ?: "Waiting for Mochy"
        trackTitle.text = prefs.getString(MochyConnectionService.KEY_TITLE, null) ?: "Nothing playing yet"
        trackArtist.text = prefs.getString(MochyConnectionService.KEY_ARTIST, null) ?: "Open Mochy and start a song."
        val detail = prefs.getString(MochyConnectionService.KEY_DETAIL, null)
            ?: "Start the connection to look for Mochy Music."
        detailLabel.text = detail
        toggleButton.text = if (enabled) "Stop background connection" else "Start background connection"
    }

    private fun card(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(18), dp(17), dp(18), dp(17))
        background = GradientDrawable().apply {
            setColor(0xFF171A25.toInt())
            cornerRadius = dp(20).toFloat()
            setStroke(dp(1), 0xFF2A2E3D.toInt())
        }
    }

    private fun spaced(): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            .apply { bottomMargin = dp(14) }

    private fun text(value: String, size: Float, color: Int, bold: Boolean = false): TextView =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            if (bold) setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.START
            includeFontPadding = true
        }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    companion object {
        private const val REQUEST_NOTIFICATIONS = 410
    }
}
