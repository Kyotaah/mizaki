package com.mizaki.app.presence

import org.junit.Assert.assertEquals
import org.junit.Test

class ForegroundActivityReducerTest {
    @Test
    fun latestResumedSelectedAppWins() {
        val active = ForegroundActivityReducer.apply(
            null,
            listOf(
                ForegroundSignal("game.one", true, 10),
                ForegroundSignal("game.one", false, 20),
                ForegroundSignal("game.two", true, 30),
            ),
            setOf("game.one", "game.two"),
        )
        assertEquals("game.two", active)
    }

    @Test
    fun backgroundEventClearsOnlyTheCurrentPackage() {
        val active = ForegroundActivityReducer.apply(
            "game.two",
            listOf(ForegroundSignal("game.one", false, 10)),
            setOf("game.one", "game.two"),
        )
        assertEquals("game.two", active)

        val cleared = ForegroundActivityReducer.apply(
            "game.two",
            listOf(ForegroundSignal("game.two", false, 20)),
            setOf("game.one", "game.two"),
        )
        assertEquals(null, cleared)
    }

    @Test
    fun unselectedAppAndScreenOffNeverRemainVisible() {
        val unselected = ForegroundActivityReducer.apply(
            null, listOf(ForegroundSignal("private.app", true, 10)), setOf("game.one"),
        )
        assertEquals(null, unselected)

        val screenOff = ForegroundActivityReducer.apply(
            "game.one", listOf(ForegroundSignal("", false, 20, screenInteractive = false)), setOf("game.one"),
        )
        assertEquals(null, screenOff)
    }
}
