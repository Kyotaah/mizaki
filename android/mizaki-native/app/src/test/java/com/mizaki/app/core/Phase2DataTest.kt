package com.mizaki.app.core

import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.data.DataException
import com.mizaki.app.core.data.FriendLists
import com.mizaki.app.core.data.FriendStatus
import com.mizaki.app.core.data.FriendsApi
import com.mizaki.app.core.data.MediaKind
import com.mizaki.app.core.data.NotificationKind
import com.mizaki.app.core.data.NotificationsApi
import com.mizaki.app.core.data.ProfileApi
import com.mizaki.app.core.data.ProfileEdit
import com.mizaki.app.core.data.ProfileMediaRules
import com.mizaki.app.core.data.ProfileRules
import com.mizaki.app.core.data.RestClient
import com.mizaki.app.core.data.toJson
import com.mizaki.app.core.data.userMessage
import com.mizaki.app.core.http.FilePart
import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpRequest
import com.mizaki.app.core.http.HttpResponse
import com.mizaki.app.core.http.MultipartBody
import com.mizaki.app.design.ProfileAppearance
import java.time.Instant
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

private val me = "11111111-1111-1111-1111-111111111111"
private val session = Session("USER_TOKEN", "R", 9_999_999_999, me, "a@b.co")
private const val KEY = "sb_publishable_kkkkkkkkkkkkkkkkkkkk"

private class Fake(val handler: (HttpRequest) -> HttpResponse) {
    val seen = mutableListOf<HttpRequest>()
    val rest = RestClient("https://x.supabase.co", KEY, "https://w.test", Http { seen += it; handler(it) })
    val last get() = seen.last()
    fun bodyJson(): JsonObject = Json.parseToJsonElement(last.body!!).jsonObject
}

private fun expectRejected(block: () -> Unit): DataException {
    try { block(); fail("expected DataException") } catch (e: DataException) { return e }
    error("unreachable")
}

class RestClientWriteTest {
    @Test fun writesSendBodyPreferKeyAndUserToken() {
        val f = Fake { HttpResponse(200, "[]") }
        f.rest.postgrestWrite("PATCH", "profiles?id=eq.1", session, JsonObject(mapOf("a" to JsonPrimitive("b"))), "return=representation")
        val r = f.last
        assertEquals("PATCH", r.method)
        assertEquals("https://x.supabase.co/rest/v1/profiles?id=eq.1", r.url)
        assertEquals("""{"a":"b"}""", r.body)
        assertEquals("return=representation", r.headers["Prefer"])
        assertEquals(KEY, r.headers["apikey"])
        assertEquals("Bearer USER_TOKEN", r.headers["Authorization"])
        assertFalse(r.headers["Authorization"]!!.contains(KEY))
    }

    @Test fun workerJsonCarriesOnlyTheUserToken() {
        val f = Fake { HttpResponse(200, "{}") }
        f.rest.workerJson("POST", "/api/profile/username", session, JsonObject(emptyMap()))
        assertNull(f.last.headers["apikey"])
        assertEquals("https://w.test/api/profile/username", f.last.url)
    }

    @Test fun rpcCallsTheFunctionPath() {
        val f = Fake { HttpResponse(204, "") }
        f.rest.rpc("mark_notifications_read", session, JsonObject(mapOf("p_ids" to JsonNull)))
        assertEquals("https://x.supabase.co/rest/v1/rpc/mark_notifications_read", f.last.url)
        assertEquals("""{"p_ids":null}""", f.last.body)
    }

    @Test fun multipartGoesOutAsRawBytesWithItsBoundary() {
        val f = Fake { HttpResponse(202, """{"success":true}""") }
        val body = MultipartBody.build(mapOf("mediaType" to "avatar"), FilePart("file", "upload.png", "image/png", byteArrayOf(1, 2, 3)), "B")
        f.rest.workerMultipart("/api/profile/media", session, body)
        assertEquals("multipart/form-data; boundary=B", f.last.contentType)
        assertTrue(f.last.bodyBytes!!.contentEquals(body.bytes))
        assertNull(f.last.body)
    }

    @Test fun writeRejectionsCarryTheServersMessage() {
        val workerMsg = expectRejected { Fake { HttpResponse(409, """{"error":"That username is already taken."}""") }.rest.workerJson("POST", "/x", session, JsonObject(emptyMap())) }
        assertEquals(DataException.Kind.Rejected, workerMsg.kind)
        assertEquals("That username is already taken.", workerMsg.message)

        val pg = expectRejected { Fake { HttpResponse(400, """{"message":"This profile text is not allowed on MIZAKI.","code":"22023"}""") }.rest.postgrestWrite("PATCH", "p", session, null) }
        assertEquals("This profile text is not allowed on MIZAKI.", pg.message)
        assertEquals("22023", pg.code)
    }

    @Test fun aRejectedPasswordIsNotAnExpiredSession() {
        val e = expectRejected { Fake { HttpResponse(403, """{"error":"That password is incorrect. Your username was not changed."}""") }.rest.workerJson("POST", "/x", session, JsonObject(emptyMap())) }
        assertEquals(DataException.Kind.Rejected, e.kind)
    }

    @Test fun a401OnAWriteStillMeansSignInAgain() {
        val e = expectRejected { Fake { HttpResponse(401, """{"error":"Please sign in again."}""") }.rest.workerJson("POST", "/x", session, JsonObject(emptyMap())) }
        assertEquals(DataException.Kind.Unauthorized, e.kind)
    }

    @Test fun readsKeepTheirOldMeaningFor403() {
        val e = expectRejected { Fake { HttpResponse(403, "") }.rest.postgrest("x", session) }
        assertEquals(DataException.Kind.Unauthorized, e.kind)
    }

    @Test fun tooManyRequestsHasAFriendlyMessage() {
        val e = expectRejected { Fake { HttpResponse(429, "") }.rest.workerJson("POST", "/x", session, JsonObject(emptyMap())) }
        assertTrue(e.message!!.contains("Too many requests"))
    }

    @Test fun anErrorNeverEchoesTheRequestBodyOrKey() {
        val f = Fake { HttpResponse(400, """{"error":"bad $KEY"}""") }
        val e = expectRejected { f.rest.workerJson("POST", "/api/profile/username", session, JsonObject(mapOf("password" to JsonPrimitive("hunter2hunter2")))) }
        assertFalse(e.message!!.contains("hunter2"))
        assertFalse(e.message!!.contains(KEY))
        assertFalse(e.message!!.contains("USER_TOKEN"))
    }

    @Test fun userMessagesAreFriendly() {
        assertEquals("Can't reach MIZAKI. Check your connection.", DataException(DataException.Kind.Network, "x").userMessage())
        assertEquals("custom dup", DataException(DataException.Kind.Rejected, "duplicate key value violates", "23505").userMessage("custom dup"))
        assertEquals("You do not have permission to do that.", DataException(DataException.Kind.Rejected, "new row violates row-level security policy", "42501").userMessage())
        assertEquals("Profile media must be approved by MIZAKI before publishing.", DataException(DataException.Kind.Rejected, "Profile media must be approved by MIZAKI before publishing.", "42501").userMessage())
        assertEquals("Nope.", DataException(DataException.Kind.Rejected, "Nope.").userMessage())
    }
}

class MultipartTest {
    @Test fun buildsFieldsThenFileThenClosingBoundary() {
        val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0, 1, 2)
        val m = MultipartBody.build(mapOf("mediaType" to "banner"), FilePart("file", "upload.png", "image/png", png), "BND")
        assertEquals("multipart/form-data; boundary=BND", m.contentType)
        val text = String(m.bytes, Charsets.ISO_8859_1)
        assertTrue(text.startsWith("--BND\r\nContent-Disposition: form-data; name=\"mediaType\"\r\n\r\nbanner\r\n--BND\r\n"))
        assertTrue(text.contains("name=\"file\"; filename=\"upload.png\"\r\nContent-Type: image/png\r\n\r\n"))
        assertTrue(text.endsWith("\r\n--BND--\r\n"))
        val start = text.indexOf("\r\n\r\n", text.indexOf("filename")) + 4
        assertTrue("binary survives untouched", m.bytes.copyOfRange(start, start + png.size).contentEquals(png))
    }

    @Test fun namesCannotBreakOutOfTheirLine() {
        val m = MultipartBody.build(emptyMap(), FilePart("file", "a\"\r\nX-Evil: 1.png", "image/png\r\nX: y", byteArrayOf(1)), "B")
        val text = String(m.bytes, Charsets.ISO_8859_1)
        assertFalse(text.contains("X-Evil: 1.png\r\n"))
        assertFalse(text.contains("\r\nX: y"))
    }

    @Test fun randomBoundariesDiffer() {
        val a = MultipartBody.build(emptyMap(), FilePart("f", "a", "image/png", byteArrayOf())).boundary
        val b = MultipartBody.build(emptyMap(), FilePart("f", "a", "image/png", byteArrayOf())).boundary
        assertTrue(a != b)
    }
}

class ProfileRulesTest {
    @Test fun displayName() {
        assertNull(ProfileRules.displayNameError("Kyo"))
        assertNull(ProfileRules.displayNameError("x".repeat(32)))
        assertEquals("Enter a display name.", ProfileRules.displayNameError("   "))
        assertEquals("Use 32 characters or fewer.", ProfileRules.displayNameError("x".repeat(33)))
    }

    @Test fun bioLimitIs160() {
        assertNull(ProfileRules.bioError("x".repeat(160)))
        assertEquals("Use 160 characters or fewer.", ProfileRules.bioError("x".repeat(161)))
    }

    @Test fun usernameMatchesTheWorkerRule() {
        assertNull(ProfileRules.usernameError("abc"))
        assertNull(ProfileRules.usernameError("A_b_9"))
        assertNull(ProfileRules.usernameError("a".repeat(20)))
        assertEquals("Use at least 3 characters.", ProfileRules.usernameError("ab"))
        assertEquals("Use 20 characters or fewer.", ProfileRules.usernameError("a".repeat(21)))
        assertEquals("Use letters, numbers and underscores only.", ProfileRules.usernameError("a b"))
        assertEquals("Use letters, numbers and underscores only.", ProfileRules.usernameError("ab-c"))
        assertEquals("Use letters, numbers and underscores only.", ProfileRules.usernameError("kyo!"))
        assertEquals("kyo_1", ProfileRules.cleanUsername("  Kyo_1 "))
    }

    @Test fun appearanceJsonRoundTripsThroughTheParser() {
        val a = ProfileAppearance("#112233", "#445566", "#778899", true, "grid", "wide", 30)
        assertEquals(a, ProfileAppearance.from(a.toJson()))
        assertEquals(listOf("background", "gradient", "accent", "colorsEnabled", "effect", "layout", "radius"), a.toJson().keys.toList())
        assertEquals(JsonPrimitive(30), a.toJson()["radius"])
        assertEquals(JsonPrimitive(true), a.toJson()["colorsEnabled"])
    }
}

class ProfileMediaRulesTest {
    private val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0)
    private val jpg = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte())
    private val gif = "GIF89a....".toByteArray()
    private val webp = "RIFF....WEBPVP8 ".toByteArray()

    @Test fun acceptsRealSignatures() {
        for ((mime, bytes) in listOf("image/png" to png, "image/jpeg" to jpg, "image/gif" to gif, "image/webp" to webp)) {
            assertNull(mime, ProfileMediaRules.error(MediaKind.Avatar, mime, bytes))
        }
    }

    @Test fun rejectsWrongTypeWrongSignatureAndEmpty() {
        assertEquals("Use a JPG, PNG, WebP or GIF image.", ProfileMediaRules.error(MediaKind.Avatar, "application/pdf", png))
        assertEquals("Use a JPG, PNG, WebP or GIF image.", ProfileMediaRules.error(MediaKind.Avatar, null, png))
        assertEquals("That file does not match its image format.", ProfileMediaRules.error(MediaKind.Avatar, "image/png", jpg))
        assertEquals("Maximum 5 MB for avatar images.", ProfileMediaRules.error(MediaKind.Avatar, "image/png", ByteArray(0)))
    }

    @Test fun avatarLimitIs5MbAndBannerIs10() {
        val big = png + ByteArray(5 * 1024 * 1024)
        assertEquals("Maximum 5 MB for avatar images.", ProfileMediaRules.error(MediaKind.Avatar, "image/png", big))
        assertNull(ProfileMediaRules.error(MediaKind.Banner, "image/png", big))
        assertEquals("Maximum 10 MB for banner images.", ProfileMediaRules.error(MediaKind.Banner, "image/png", png + ByteArray(10 * 1024 * 1024)))
    }

    @Test fun truncatedHeadersAreNotImages() {
        assertFalse(ProfileMediaRules.signatureMatches(byteArrayOf(0x89.toByte(), 0x50), "image/png"))
        assertFalse(ProfileMediaRules.signatureMatches("RIFF".toByteArray(), "image/webp"))
        assertFalse(ProfileMediaRules.signatureMatches(png, "image/bmp"))
    }
}

class ProfileApiEditTest {
    private val row = """[{"id":"$me","username":"kyo","display_name":"New","bio":"b","avatar_url":null,"banner_url":null,"profile_appearance":{}}]"""

    @Test fun updateSendsOnlyNameBioAndAppearance() {
        val f = Fake { HttpResponse(200, row) }
        val saved = ProfileApi(f.rest).updateProfile(session, ProfileEdit("  New  ", "b", ProfileAppearance.Default.copy(colorsEnabled = true)))
        assertEquals("New", saved.displayName)
        val r = f.last
        assertEquals("PATCH", r.method)
        assertTrue(r.url.startsWith("https://x.supabase.co/rest/v1/profiles?id=eq.$me&select="))
        assertEquals("return=representation", r.headers["Prefer"])
        val sent = f.bodyJson()
        assertEquals(setOf("display_name", "bio", "profile_appearance"), sent.keys)
        assertEquals(JsonPrimitive("New"), sent["display_name"])
        assertFalse("never touches username or media", sent.containsKey("username") || sent.containsKey("avatar_url") || sent.containsKey("banner_url"))
    }

    @Test fun invalidTextIsRefusedBeforeAnyRequest() {
        val f = Fake { HttpResponse(200, row) }
        val api = ProfileApi(f.rest)
        expectRejected { api.updateProfile(session, ProfileEdit("   ", "", ProfileAppearance.Default)) }
        expectRejected { api.updateProfile(session, ProfileEdit("ok", "x".repeat(161), ProfileAppearance.Default)) }
        assertTrue(f.seen.isEmpty())
    }

    @Test fun theServersTextRuleSurfaces() {
        val f = Fake { HttpResponse(400, """{"message":"This profile text is not allowed on MIZAKI.","code":"22023"}""") }
        val e = expectRejected { ProfileApi(f.rest).updateProfile(session, ProfileEdit("ok", "", ProfileAppearance.Default)) }
        assertEquals("This profile text is not allowed on MIZAKI.", e.userMessage())
    }

    @Test fun usernameGoesToTheWorkerWithThePassword() {
        val f = Fake { HttpResponse(200, """{"success":true,"username":"kyo_2"}""") }
        val name = ProfileApi(f.rest).changeUsername(session, " Kyo_2 ", "correct horse")
        assertEquals("kyo_2", name)
        assertEquals("https://w.test/api/profile/username", f.last.url)
        assertEquals(JsonPrimitive("kyo_2"), f.bodyJson()["username"])
        assertEquals(JsonPrimitive("correct horse"), f.bodyJson()["password"])
        assertNull("the publishable key is not used for Worker calls", f.last.headers["apikey"])
    }

    @Test fun wrongPasswordAndTakenNameAreShownAsTheServerSaysThem() {
        val wrong = expectRejected { ProfileApi(Fake { HttpResponse(403, """{"error":"That password is incorrect. Your username was not changed."}""") }.rest).changeUsername(session, "kyo_2", "nope") }
        assertEquals("That password is incorrect. Your username was not changed.", wrong.userMessage())
        assertFalse(wrong.message!!.contains("nope"))
        val taken = expectRejected { ProfileApi(Fake { HttpResponse(409, """{"error":"That username is already taken."}""") }.rest).changeUsername(session, "kyo_2", "pw") }
        assertEquals("That username is already taken.", taken.userMessage())
    }

    @Test fun badUsernameOrEmptyPasswordNeverLeavesThePhone() {
        val f = Fake { HttpResponse(200, "{}") }
        expectRejected { ProfileApi(f.rest).changeUsername(session, "a!", "pw") }
        expectRejected { ProfileApi(f.rest).changeUsername(session, "abc", "") }
        assertTrue(f.seen.isEmpty())
    }

    @Test fun uploadChecksTheImageAndReturnsTheImmediatelyPublishedUrl() {
        val publicUrl = "https://x.supabase.co/storage/v1/object/public/profile-media/$me/banner-1.png"
        val f = Fake { HttpResponse(200, """{"success":true,"status":"published","mediaType":"banner","url":"$publicUrl"}""") }
        val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0)
        assertEquals(publicUrl, ProfileApi(f.rest).uploadMedia(session, MediaKind.Banner, "image/png", png))
        assertEquals("https://w.test/api/profile/media", f.last.url)
        assertTrue(f.last.contentType!!.startsWith("multipart/form-data; boundary="))
        val text = String(f.last.bodyBytes!!, Charsets.ISO_8859_1)
        assertTrue(text.contains("name=\\"mediaType\\"\\r\\n\\r\\nbanner"))
        assertTrue(text.contains("filename=\\"upload.png\\""))
    }

    @Test fun uploadDoesNotTreatAQueuedReviewAsPublished() {
        val f = Fake { HttpResponse(202, """{"success":true,"status":"pending"}""") }
        val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0)
        val error = expectRejected { ProfileApi(f.rest).uploadMedia(session, MediaKind.Avatar, "image/png", png) }
        assertEquals(DataException.Kind.Server, error.kind)
    }

    @Test fun aBadImageIsRefusedLocally() {
        val f = Fake { HttpResponse(202, "{}") }
        expectRejected { ProfileApi(f.rest).uploadMedia(session, MediaKind.Avatar, "image/png", byteArrayOf(1, 2, 3)) }
        assertTrue(f.seen.isEmpty())
    }

    @Test fun removingAPictureSetsItToNull() {
        val f = Fake { HttpResponse(200, row) }
        ProfileApi(f.rest).removeMedia(session, MediaKind.Avatar)
        assertEquals(JsonNull, f.bodyJson()["avatar_url"])
        assertEquals(setOf("avatar_url"), f.bodyJson().keys)
    }
}

class FriendsApiTest {
    private val a = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    private val b = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
    private val c = "cccccccc-cccc-cccc-cccc-cccccccccccc"
    private val d = "dddddddd-dddd-dddd-dddd-dddddddddddd"

    private fun friendsFake(): Fake = Fake { req ->
        when {
            req.url.contains("/friendships?") -> HttpResponse(200, """[
              {"id":"f1","requester_id":"$a","addressee_id":"$me","status":"pending","created_at":"2026-12-03T00:00:00Z"},
              {"id":"f2","requester_id":"$me","addressee_id":"$b","status":"pending","created_at":"2026-12-02T00:00:00Z"},
              {"id":"f3","requester_id":"$me","addressee_id":"$c","status":"accepted","created_at":"2026-12-01T00:00:00Z"},
              {"id":"f4","requester_id":"$d","addressee_id":"$me","status":"accepted","created_at":"2026-11-01T00:00:00Z"},
              {"id":"f5","requester_id":"$me","addressee_id":"ffffffff-ffff-ffff-ffff-ffffffffffff","status":"pending","created_at":"2026-10-01T00:00:00Z"}]""")
            else -> HttpResponse(200, """[
              {"id":"$a","username":"amy","display_name":"Amy","avatar_url":null},
              {"id":"$b","username":"bob","display_name":"Bob","avatar_url":"https://x/y.png"},
              {"id":"$c","username":"cat","display_name":"zed cat","avatar_url":null},
              {"id":"$d","username":"dan","display_name":"Dan","avatar_url":null}]""")
        }
    }

    @Test fun listsAreSplitLikeTheWebsite() {
        val f = friendsFake()
        val lists = FriendsApi(f.rest).list(session)
        assertEquals(listOf("f1"), lists.incoming.map { it.id })
        assertEquals(listOf("f2"), lists.outgoing.map { it.id })
        assertEquals("accepted friends sort by name", listOf("f4", "f3"), lists.friends.map { it.id })
        assertTrue("a request whose profile can't be read is dropped", lists.relationTo("ffffffff-ffff-ffff-ffff-ffffffffffff") == null)
        assertEquals("Bob", lists.outgoing.single().person.displayName)
        assertTrue(lists.outgoing.single().sentByMe)
        assertFalse(lists.incoming.single().sentByMe)
        assertTrue(f.seen[0].url.contains("or=(requester_id.eq.$me,addressee_id.eq.$me)"))
        assertTrue(f.seen[1].url.contains("id=in.($a,$b,$c,$d,ffffffff-ffff-ffff-ffff-ffffffffffff)") || f.seen[1].url.contains("id=in."))
    }

    @Test fun noRowsMeansNoSecondRequest() {
        val f = Fake { HttpResponse(200, "[]") }
        assertTrue(FriendsApi(f.rest).list(session).isEmpty)
        assertEquals(1, f.seen.size)
    }

    @Test fun searchNeedsTwoCharactersAndCleansTheTerm() {
        val f = Fake { HttpResponse(200, """[{"id":"$a","username":"amy","display_name":"Amy","avatar_url":null}]""") }
        val api = FriendsApi(f.rest)
        assertTrue(api.search(session, "a").isEmpty()); assertTrue(api.search(session, "@@ ").isEmpty())
        assertTrue(f.seen.isEmpty())
        assertEquals("amy", api.search(session, "  @Am!y&order=x ").single().username)
        val url = f.last.url
        assertTrue(url, url.contains("username=ilike.Amyorderx*"))
        assertTrue(url.contains("id=neq.$me"))
        assertTrue(url.contains("limit=8"))
    }

    @Test fun cleanSearchMatchesTheWebsite() {
        assertEquals("ab_1", FriendsApi.cleanSearch("@ab_1"))
        assertEquals("a".repeat(20), FriendsApi.cleanSearch("a".repeat(30)))
        assertEquals("", FriendsApi.cleanSearch("é!"))
    }

    @Test fun sendAcceptAndRemoveUseTheRightRows() {
        val f = Fake { HttpResponse(204, "") }
        val api = FriendsApi(f.rest) { Instant.parse("2026-12-13T10:00:00Z") }
        api.sendRequest(session, a)
        assertEquals("POST", f.last.method)
        assertTrue(f.last.url.endsWith("/rest/v1/friendships"))
        assertEquals(JsonPrimitive(me), f.bodyJson()["requester_id"])
        assertEquals(JsonPrimitive(a), f.bodyJson()["addressee_id"])
        assertEquals(JsonPrimitive("pending"), f.bodyJson()["status"])

        api.accept(session, "f1")
        assertEquals("PATCH", f.last.method)
        assertTrue(f.last.url.endsWith("friendships?id=eq.f1&addressee_id=eq.$me&status=eq.pending"))
        assertEquals(JsonPrimitive("accepted"), f.bodyJson()["status"])
        assertEquals(JsonPrimitive("2026-12-13T10:00:00Z"), f.bodyJson()["accepted_at"])

        api.remove(session, "f1")
        assertEquals("DELETE", f.last.method)
        assertTrue(f.last.url.endsWith("friendships?id=eq.f1"))
        assertNull(f.last.body)
    }

    @Test fun duplicateRequestHasTheWebsiteWording() {
        val f = Fake { HttpResponse(409, """{"code":"23505","message":"duplicate key value violates unique constraint \"friendships_pair_unique\""}""") }
        val e = expectRejected { FriendsApi(f.rest).sendRequest(session, a) }
        assertEquals("A request or friendship with this member already exists.", e.userMessage("A request or friendship with this member already exists."))
    }

    @Test fun relationLookup() {
        val lists = FriendsApi(friendsFake().rest).list(session)
        assertEquals(FriendStatus.Accepted, lists.relationTo(c)!!.status)
        assertEquals(FriendStatus.Pending, lists.relationTo(a)!!.status)
        assertTrue(FriendLists.Empty.isEmpty)
    }
}

class NotificationsApiTest {
    @Test fun mapsRowsAndActorNames() {
        val f = Fake { req ->
            if (req.url.contains("/notifications?")) HttpResponse(200, """[
              {"id":12,"kind":"reply","actor_id":"a1","preview":"hello","created_at":"2026-12-13T01:00:00Z","read_at":null},
              {"id":11,"kind":"everyone","actor_id":null,"preview":"@everyone","created_at":"2026-12-12T01:00:00Z","read_at":"2026-12-12T02:00:00Z"},
              {"id":10,"kind":"mention","actor_id":"a1","preview":"hi","created_at":"2026-12-11T01:00:00Z","read_at":null}]""")
            else HttpResponse(200, """[{"id":"a1","display_name":"Amy"}]""")
        }
        val items = NotificationsApi(f.rest).list(session)
        assertEquals(listOf(12L, 11L, 10L), items.map { it.id })
        assertEquals(NotificationKind.Reply, items[0].kind); assertEquals("Amy", items[0].actorName); assertFalse(items[0].read)
        assertEquals(NotificationKind.Everyone, items[1].kind); assertNull(items[1].actorName); assertTrue(items[1].read)
        assertEquals(NotificationKind.Mention, items[2].kind)
        assertTrue(f.seen[0].url.contains("order=id.desc&limit=40"))
    }

    @Test fun aMissingTableMeansNoNotificationsYet() {
        assertTrue(NotificationsApi(Fake { HttpResponse(404, """{"message":"relation does not exist"}""") }.rest).list(session).isEmpty())
    }

    @Test fun otherErrorsStillSurface() {
        expectRejected { NotificationsApi(Fake { HttpResponse(500, "") }.rest).list(session) }
    }

    @Test fun markReadSendsIdsOrNullForAll() {
        val f = Fake { HttpResponse(204, "") }
        NotificationsApi(f.rest).markRead(session, listOf(1L, 2L))
        assertEquals(JsonArray(listOf(JsonPrimitive(1L), JsonPrimitive(2L))), f.bodyJson()["p_ids"])
        NotificationsApi(f.rest).markRead(session, null)
        assertEquals(JsonNull, f.bodyJson()["p_ids"])
    }

    @Test fun markReadIgnoresAMissingFunction() {
        NotificationsApi(Fake { HttpResponse(404, "") }.rest).markRead(session, null)
    }
}
