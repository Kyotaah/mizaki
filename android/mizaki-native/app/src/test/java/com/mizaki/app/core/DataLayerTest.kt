package com.mizaki.app.core

import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.data.AchievementCard
import com.mizaki.app.core.data.AchievementDefinition
import com.mizaki.app.core.data.AchievementsApi
import com.mizaki.app.core.data.AchievementsModel
import com.mizaki.app.core.data.DataException
import com.mizaki.app.core.data.ProfileApi
import com.mizaki.app.core.data.RestClient
import com.mizaki.app.core.data.SecretAchievement
import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpRequest
import com.mizaki.app.core.http.HttpResponse
import com.mizaki.app.core.http.NetworkException
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class RestClientTest {
    private val key = "sb_publishable_" + "k".repeat(20)
    private val session = Session("USER_TOKEN", "R", 9_999_999_999, "u1", "a@b.co")
    private val seen = mutableListOf<HttpRequest>()

    private fun client(handler: (HttpRequest) -> HttpResponse) =
        RestClient("https://x.supabase.co/", key, "https://w.test/", Http { seen += it; handler(it) })

    @Test fun postgrestSendsKeyAsApiKeyAndUserTokenAsBearer() {
        client { HttpResponse(200, "[]") }.postgrest("profiles?select=id", session)
        val r = seen.single()
        assertEquals("https://x.supabase.co/rest/v1/profiles?select=id", r.url)
        assertEquals(key, r.headers["apikey"])
        assertEquals("Bearer USER_TOKEN", r.headers["Authorization"])
        assertFalse("the publishable key must never be a bearer token", r.headers["Authorization"]!!.contains(key))
    }

    @Test fun workerCallsCarryOnlyTheUserToken() {
        client { HttpResponse(200, "{}") }.worker("POST", "/api/achievements/check", session)
        val r = seen.single()
        assertEquals("https://w.test/api/achievements/check", r.url)
        assertEquals("POST", r.method)
        assertNull(r.headers["apikey"])
        assertEquals("Bearer USER_TOKEN", r.headers["Authorization"])
    }

    @Test fun statusCodesMapToKinds() {
        fun kind(status: Int): DataException.Kind {
            try { client { HttpResponse(status, "") }.postgrest("x", session); fail() } catch (e: DataException) { return e.kind }
            error("unreachable")
        }
        assertEquals(DataException.Kind.Unauthorized, kind(401))
        assertEquals(DataException.Kind.Unauthorized, kind(403))
        assertEquals(DataException.Kind.NotFound, kind(404))
        assertEquals(DataException.Kind.Server, kind(500))
    }

    @Test fun networkFailureIsReported() {
        try { client { throw NetworkException(IOException("down")) }.postgrest("x", session); fail() } catch (e: DataException) {
            assertEquals(DataException.Kind.Network, e.kind)
        }
    }

    @Test fun errorsNeverContainTheTokenOrKey() {
        try { client { HttpResponse(500, "boom $key USER_TOKEN") }.postgrest("x", session); fail() } catch (e: DataException) {
            assertFalse(e.message!!.contains("USER_TOKEN")); assertFalse(e.message!!.contains(key))
        }
    }
}

class ProfileApiTest {
    private val session = Session("T", "R", 9_999_999_999, "u1", null)

    private fun api(body: String, status: Int = 200) =
        ProfileApi(RestClient("https://x.supabase.co", "k", "https://w.test", Http { HttpResponse(status, body) }))

    @Test fun parsesTheFullRow() {
        val row = """[{"id":"u1","username":"kyo","display_name":"Kyo","bio":"hi","avatar_url":"https://a/b.png","banner_url":null,
            "decoration_id":"halo","profile_appearance":{"colorsEnabled":true,"background":"#112233","effect":"grid","radius":30},
            "roblox_username":"KyoRb","roblox_verified_at":"2026-01-01T00:00:00Z","created_at":"2025-12-01T00:00:00Z"}]"""
        val p = api(row).fetchProfile(session)
        assertEquals("kyo", p.username); assertEquals("Kyo", p.displayName); assertEquals("halo", p.decorationId)
        assertNull(p.bannerUrl)
        assertTrue(p.robloxVerified); assertEquals("KyoRb", p.robloxUsername)
        assertTrue(p.appearance.colorsEnabled); assertEquals("grid", p.appearance.effect); assertEquals(30, p.appearance.radius)
    }

    @Test fun emptyResultIsNotFound() {
        try { api("[]").fetchProfile(session); fail() } catch (e: DataException) { assertEquals(DataException.Kind.NotFound, e.kind) }
    }

    @Test fun nullAppearanceGetsDefaults() {
        val p = api("""[{"id":"u1","username":"a","display_name":"A","bio":"","profile_appearance":null}]""").fetchProfile(session)
        assertFalse(p.appearance.colorsEnabled); assertEquals("none", p.appearance.effect)
        assertFalse(p.robloxVerified)
    }
}

class AchievementsApiTest {
    private val session = Session("T", "R", 9_999_999_999, "u1", null)
    private val seen = mutableListOf<String>()

    private val defs = """[
      {"id":"a1","name":"First steps","description":"Join","category":"Community","rarity":"common","icon":"glyph:star","requirement_type":"manual","requirement_value":{}},
      {"id":"a2","name":"Badge hunter","description":"Own badges","category":"Roblox","rarity":"rare","icon":"glyph:medal","requirement_type":"roblox_badge_count","requirement_value":{"count":50}}]"""

    private fun api(secrets: HttpResponse = HttpResponse(200, """{"achievements":[]}"""), check: HttpResponse = HttpResponse(200, "{}")) =
        AchievementsApi(RestClient("https://x.supabase.co", "k", "https://w.test", Http { r ->
            seen += "${r.method} ${r.url.substringAfter("//")}"
            when {
                r.url.endsWith("/api/achievements/check") -> check
                r.url.contains("achievement_definitions") -> HttpResponse(200, defs)
                r.url.contains("user_achievements") -> HttpResponse(200, """[{"achievement_id":"a1"}]""")
                r.url.contains("achievement_progress") -> HttpResponse(200, """[{"achievement_id":"a2","current_value":12}]""")
                r.url.contains("earned-secrets") -> secrets
                else -> HttpResponse(404, "")
            }
        }))

    @Test fun mergesDefinitionsUnlocksAndProgress() {
        val cards = api().load(session)
        assertEquals(2, cards.size)
        assertTrue(cards[0].unlocked); assertFalse(cards[1].unlocked)
        assertEquals(12, cards[1].progress); assertEquals(50, cards[1].goal); assertTrue(cards[1].progressTracked)
        assertFalse(cards[0].progressTracked)
    }

    @Test fun runsTheServerSideCheckFirstLikeTheWebsite() {
        api().load(session)
        assertEquals("POST w.test/api/achievements/check", seen.first())
    }

    @Test fun aFailedCheckStillShowsAchievements() {
        assertEquals(2, api(check = HttpResponse(500, "")).load(session).size)
    }

    @Test fun anExpiredSessionSurfaces() {
        try { api(check = HttpResponse(401, "")).load(session); fail() } catch (e: DataException) {
            assertEquals(DataException.Kind.Unauthorized, e.kind)
        }
    }

    @Test fun earnedSecretsAppearOnce() {
        val s = HttpResponse(200, """{"achievements":[{"id":"s1","name":"Hidden","description":"d","category":"Secret","rarity":"secret","icon":"glyph:spark"}]}""")
        val cards = api(secrets = s).load(session)
        assertEquals(3, cards.size)
        assertTrue(cards.last().unlocked); assertEquals("Awarded by staff", AchievementsModel.status(cards.last().copy(unlocked = false)))
    }

    @Test fun secretsRouteFailureIsIgnored() {
        assertEquals(2, api(secrets = HttpResponse(500, "")).load(session).size)
    }
}

class AchievementsModelTest {
    private fun card(id: String, name: String = id, cat: String = "A", unlocked: Boolean = false, p: Long = 0, g: Long = 1, tracked: Boolean = false, type: String = "x") =
        AchievementCard(id, name, "desc $name", cat, "common", "glyph:star", type, p, g, tracked, unlocked)

    @Test fun categoriesStartWithAllAndAreUnique() {
        assertEquals(listOf("All", "A", "B"), AchievementsModel.categories(listOf(card("1"), card("2", cat = "B"), card("3"))))
    }

    @Test fun filterBySearchCategoryAndUnlocked() {
        val cards = listOf(card("1", "Alpha", "A", true), card("2", "Beta", "B"), card("3", "Alphabet", "B", true))
        assertEquals(listOf("1", "3"), AchievementsModel.filter(cards, "All", "alpha", false).map { it.id })
        assertEquals(listOf("3"), AchievementsModel.filter(cards, "B", "alpha", true).map { it.id })
        assertEquals(3, AchievementsModel.filter(cards, "All", "  ", false).size)
        assertEquals(listOf("2"), AchievementsModel.filter(cards, "B", "DESC beta", false).map { it.id })
    }

    @Test fun percentRoundsAndHandlesEmpty() {
        assertEquals(0, AchievementsModel.percent(emptyList()))
        assertEquals(33, AchievementsModel.percent(listOf(card("1", unlocked = true), card("2"), card("3"))))
        assertEquals(67, AchievementsModel.percent(listOf(card("1", unlocked = true), card("2", unlocked = true), card("3"))))
    }

    @Test fun statusLines() {
        assertEquals("Unlocked", AchievementsModel.status(card("1", unlocked = true)))
        assertEquals("1,200 of 5,000", AchievementsModel.status(card("1", p = 1200, g = 5000, tracked = true)))
        assertEquals("Awarded by staff", AchievementsModel.status(card("1", type = "manual")))
        assertEquals("Complete the requirement", AchievementsModel.status(card("1")))
    }

    @Test fun goalIsAtLeastOne() {
        val c = AchievementsModel.build(listOf(AchievementDefinition("a", "n", "d", "c", "common", "i", "x", 0)), emptySet(), emptyMap(), emptyList())
        assertEquals(1, c.single().goal)
    }

    @Test fun secretDoesNotDuplicateADefinition() {
        val defs = listOf(AchievementDefinition("a", "n", "d", "c", "secret", "i", "manual", 1))
        val out = AchievementsModel.build(defs, setOf("a"), emptyMap(), listOf(SecretAchievement("a", "n", "d", "c", "secret", "i")))
        assertEquals(1, out.size)
    }
}
