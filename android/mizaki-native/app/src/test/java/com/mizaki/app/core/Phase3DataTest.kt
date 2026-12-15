package com.mizaki.app.core

import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.chat.LinkSplitter
import com.mizaki.app.core.chat.TextPart
import com.mizaki.app.core.chat.Timeline
import com.mizaki.app.core.data.ChatApi
import com.mizaki.app.core.data.ChatMessage
import com.mizaki.app.core.data.DataException
import com.mizaki.app.core.data.MessageRules
import com.mizaki.app.core.data.RestClient
import com.mizaki.app.core.data.ServerRules
import com.mizaki.app.core.data.ServersApi
import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpRequest
import com.mizaki.app.core.http.HttpResponse
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

private const val ME = "11111111-1111-1111-1111-111111111111"
private val sess = Session("USER_TOKEN", "R", 9_999_999_999, ME, "a@b.co")
private const val PUB_KEY = "sb_publishable_kkkkkkkkkkkkkkkkkkkk"

private class Net3(val handler: (HttpRequest) -> HttpResponse) {
    val seen = mutableListOf<HttpRequest>()
    val rest = RestClient("https://x.supabase.co", PUB_KEY, "https://w.test", Http { seen += it; handler(it) })
    val last get() = seen.last()
    fun bodyJson(): JsonObject = Json.parseToJsonElement(last.body!!).jsonObject
}

private fun rejected(block: () -> Unit): DataException {
    try { block(); fail("expected DataException") } catch (e: DataException) { return e }
    error("unreachable")
}

private fun msg(id: Long, author: String, at: String, text: String = "x") =
    ChatMessage(id, "c", "s", author, text, null, 0, at, null)

class ServersApiTest {
    @Test fun mineReadsMembershipsThenServersOldestFirst() {
        val n = Net3 { r ->
            if (r.url.contains("/server_members")) HttpResponse(200, """[{"server_id":"s1"},{"server_id":"s2"}]""")
            else HttpResponse(200, """[{"id":"s1","name":"Obby","description":"d","icon_url":null,"owner_id":"o","is_public":true,"invite_code":"abc","created_at":"2026-12-01T00:00:00+00:00"},
                |{"id":"s2","name":"Two","description":"","icon_url":"https://i/x.png","owner_id":"o","is_public":false,"invite_code":"def","created_at":"2026-12-02T00:00:00+00:00"}]""".trimMargin())
        }
        val list = ServersApi(n.rest).mine(sess)
        assertEquals(listOf("Obby", "Two"), list.map { it.name })
        assertEquals(null, list[0].iconUrl)
        assertEquals("https://i/x.png", list[1].iconUrl)
        assertFalse(list[1].isPublic)
        assertTrue(n.seen[0].url.endsWith("server_members?select=server_id&user_id=eq.$ME"))
        assertTrue(n.seen[1].url.contains("id=in.(s1,s2)&order=created_at.asc"))
        assertEquals("Bearer USER_TOKEN", n.seen[1].headers["Authorization"])
    }

    @Test fun mineIsEmptyWithoutSecondRequest() {
        val n = Net3 { HttpResponse(200, "[]") }
        assertTrue(ServersApi(n.rest).mine(sess).isEmpty())
        assertEquals(1, n.seen.size)
    }

    @Test fun discoverAsksForPublicServersNewestFirst() {
        val n = Net3 { HttpResponse(200, "[]") }
        ServersApi(n.rest).discover(sess)
        assertTrue(n.last.url.contains("is_public=eq.true&order=created_at.desc&limit=30"))
    }

    @Test fun createChecksLimitsThenCallsTheFunction() {
        val n = Net3 { HttpResponse(200, "\"22222222-2222-2222-2222-222222222222\"") }
        val api = ServersApi(n.rest)
        assertEquals("22222222-2222-2222-2222-222222222222", api.create(sess, "  Obby Builders ", " fun ", false))
        assertTrue(n.last.url.endsWith("/rpc/create_server"))
        assertEquals("Obby Builders", n.bodyJson()["p_name"]!!.toString().trim('"'))
        assertEquals("false", n.bodyJson()["p_is_public"].toString())

        val before = n.seen.size
        assertEquals("A server name needs at least 2 characters.", rejected { api.create(sess, " a ", "", true) }.message)
        assertEquals("A server name can be up to 40 characters.", rejected { api.create(sess, "x".repeat(41), "", true) }.message)
        assertEquals("A description can be up to 200 characters.", rejected { api.create(sess, "ok", "d".repeat(201), true) }.message)
        assertEquals("nothing is sent for invalid input", before, n.seen.size)
    }

    @Test fun joinAcceptsALinkOrACodeAndShowsTheServersOwnError() {
        val n = Net3 { HttpResponse(200, "\"33333333-3333-3333-3333-333333333333\"") }
        val api = ServersApi(n.rest)
        api.join(sess, "https://mizaki.mizaki.workers.dev/join/AbC123?ref=x#top")
        assertEquals("abc123", n.bodyJson()["p_invite"]!!.toString().trim('"'))
        api.join(sess, "  ABC123  ")
        assertEquals("abc123", n.bodyJson()["p_invite"]!!.toString().trim('"'))
        assertEquals("Paste an invite code or link first.", rejected { api.join(sess, "   ") }.message)

        val bad = Net3 { HttpResponse(400, """{"message":"That invite is not valid.","code":"P0001"}""") }
        val e = rejected { ServersApi(bad.rest).join(sess, "nope") }
        assertEquals(DataException.Kind.Rejected, e.kind)
        assertEquals("That invite is not valid.", e.message)
    }

    @Test fun inviteCodeParsing() {
        // Same as inviteCodeFrom in src/pages/Servers.tsx for codes and plain links...
        assertEquals("abc", ServerRules.inviteCodeFrom("abc"))
        assertEquals("abc", ServerRules.inviteCodeFrom("https://site/join/abc"))
        assertEquals("abc", ServerRules.inviteCodeFrom("https://site/join/abc/"))
        assertEquals("abc", ServerRules.inviteCodeFrom("  ABC  "))
        assertEquals("", ServerRules.inviteCodeFrom(""))
        // ...and better for links that carry parameters (the website would return "x=1" for the first one).
        assertEquals("abc", ServerRules.inviteCodeFrom("https://site/join/ABC?x=1"))
        assertEquals("abc123", ServerRules.inviteCodeFrom("https://site/join/AbC123?ref=x#top"))
        assertEquals("abc", ServerRules.inviteCodeFrom("https://site/join/abc#frag"))
    }

    @Test fun leaveRequiresARowToHaveBeenRemoved() {
        val ok = Net3 { HttpResponse(200, """[{"user_id":"$ME"}]""") }
        ServersApi(ok.rest).leave(sess, "s1")
        assertEquals("DELETE", ok.last.method)
        assertTrue(ok.last.url.contains("server_members?server_id=eq.s1&user_id=eq.$ME"))
        assertEquals("return=representation", ok.last.headers["Prefer"])

        val none = Net3 { HttpResponse(200, "[]") }
        assertEquals("You aren't a member of that server.", rejected { ServersApi(none.rest).leave(sess, "s1") }.message)
    }

    @Test fun channelsFallBackWhenSlowmodeColumnIsMissing() {
        val n = Net3 { r ->
            if (r.url.contains("slowmode_seconds")) HttpResponse(400, """{"message":"column channels.slowmode_seconds does not exist","code":"42703"}""")
            else HttpResponse(200, """[{"id":"c1","server_id":"s1","name":"general","topic":"hi","position":0},{"id":"c2","server_id":"s1","name":"memes","topic":"","position":1}]""")
        }
        val list = ServersApi(n.rest).channels(sess, "s1")
        assertEquals(listOf("general", "memes"), list.map { it.name })
        assertEquals(0, list[0].slowmodeSeconds)
        assertEquals(2, n.seen.size)
    }

    @Test fun channelsKeepSlowmodeWhenAvailable() {
        val n = Net3 { HttpResponse(200, """[{"id":"c1","server_id":"s1","name":"general","topic":"","position":0,"slowmode_seconds":30}]""") }
        assertEquals(30, ServersApi(n.rest).channels(sess, "s1")[0].slowmodeSeconds)
        assertEquals(1, n.seen.size)
    }

    @Test fun aNetworkOrAuthFailureIsNotMistakenForAMissingColumn() {
        val n = Net3 { HttpResponse(401, "{}") }
        assertEquals(DataException.Kind.Unauthorized, rejected { ServersApi(n.rest).channels(sess, "s1") }.kind)
        assertEquals(1, n.seen.size)
    }

    @Test fun membersFallBackAndParseNulls() {
        val n = Net3 { r ->
            if (r.url.contains("nickname")) HttpResponse(400, """{"message":"column does not exist"}""")
            else HttpResponse(200, """[{"server_id":"s1","user_id":"u1","role_id":null,"joined_at":"2026-12-01T00:00:00+00:00"}]""")
        }
        val m = ServersApi(n.rest).members(sess, "s1").single()
        assertNull(m.roleId); assertNull(m.nickname); assertNull(m.timedOutUntil)
    }

    @Test fun rolesCarryTheDeletePermission() {
        val n = Net3 { HttpResponse(200, """[{"id":"r1","server_id":"s1","name":"Mod","color":"#fff","position":1,"is_default":false,"can_delete_messages":true,"can_manage_server":false}]""") }
        val r = ServersApi(n.rest).roles(sess, "s1").single()
        assertTrue(r.canDeleteMessages); assertFalse(r.canManageServer)
    }

    private val serverRow = """{"id":"s1","name":"Obby","description":"d","icon_url":null,"owner_id":"o","is_public":true,"invite_code":"abc","created_at":"2026-12-01T00:00:00+00:00"}"""

    @Test fun getReadsOneServerById() {
        val n = Net3 { HttpResponse(200, "[$serverRow]") }
        val s = ServersApi(n.rest).get(sess, "s1")
        assertEquals("Obby", s?.name)
        assertTrue(n.last.url.contains("servers?") && n.last.url.contains("id=eq.s1"))
        assertEquals("Bearer USER_TOKEN", n.last.headers["Authorization"])
        assertEquals(PUB_KEY, n.last.headers["apikey"])
    }

    @Test fun getReturnsNullWhenTheMemberCannotSeeTheServer() {
        // Row Level Security hides a private server from non-members: the answer is an empty list, not an error.
        assertNull(ServersApi(Net3 { HttpResponse(200, "[]") }.rest).get(sess, "s9"))
    }

    @Test fun getEncodesTheIdSoItCannotAddQueryParts() {
        val n = Net3 { HttpResponse(200, "[]") }
        ServersApi(n.rest).get(sess, "s1&owner_id=eq.x")
        assertFalse(n.last.url.contains("&owner_id=eq.x"))
    }
}

class ChatApiTest {
    private val row = """{"id":7,"channel_id":"c1","server_id":"s1","author_id":"u1","content":"hi","reply_to":null,"attachments":[{"id":"a"}],"created_at":"2026-12-14T09:00:00.5+00:00","edited_at":null}"""

    @Test fun latestAsksNewestFirstAndReturnsOldestFirst() {
        val n = Net3 { HttpResponse(200, "[" + (3 downTo 1).joinToString(",") { """{"id":$it,"channel_id":"c1","server_id":"s1","author_id":"u","content":"m$it","created_at":"2026-12-14T09:00:00+00:00"}""" } + "]") }
        val list = ChatApi(n.rest).latest(sess, "c1")
        assertEquals(listOf(1L, 2L, 3L), list.map { it.id })
        assertTrue(n.last.url.contains("channel_id=eq.c1&order=id.desc&limit=50"))
    }

    @Test fun beforeAndAfterUseTheIdCursor() {
        val n = Net3 { HttpResponse(200, "[]") }
        val api = ChatApi(n.rest)
        api.before(sess, "c1", 40)
        assertTrue(n.last.url.contains("&id=lt.40&order=id.desc&limit=50"))
        api.after(sess, "c1", 40)
        assertTrue(n.last.url.contains("&id=gt.40&order=id.asc&limit=100"))
    }

    @Test fun messagesParseReplyAttachmentsAndEdits() {
        val n = Net3 { HttpResponse(200, "[" + row.replace("\"reply_to\":null", "\"reply_to\":5").replace("\"edited_at\":null", "\"edited_at\":\"2026-12-14T09:01:00+00:00\"") + "]") }
        val m = ChatApi(n.rest).after(sess, "c1", 0).single()
        assertEquals(7L, m.id); assertEquals(5L, m.replyTo); assertEquals(1, m.attachmentCount)
        assertEquals("2026-12-14T09:01:00+00:00", m.editedAt)
    }

    @Test fun sendPostsOnlyWhatTheDatabaseAllowsAndTrims() {
        val n = Net3 { HttpResponse(201, "[$row]") }
        val sent = ChatApi(n.rest).send(sess, "c1", "  hello  ", 5)
        assertEquals("POST", n.last.method)
        assertTrue(n.last.url.contains("/rest/v1/messages?select="))
        assertEquals("return=representation", n.last.headers["Prefer"])
        val body = n.bodyJson()
        assertEquals(setOf("channel_id", "author_id", "content", "reply_to"), body.keys)
        assertEquals("hello", body["content"]!!.toString().trim('"'))
        assertEquals(ME, body["author_id"]!!.toString().trim('"'))
        assertEquals("5", body["reply_to"].toString())
        assertEquals(7L, sent.id)
        ChatApi(n.rest).send(sess, "c1", "no reply", null)
        assertEquals("null", n.bodyJson()["reply_to"].toString())
    }

    @Test fun sendRefusesEmptyAndTooLongBeforeAnyRequest() {
        val n = Net3 { HttpResponse(201, "[$row]") }
        val api = ChatApi(n.rest)
        assertEquals("Write a message first.", rejected { api.send(sess, "c1", "   \n ", null) }.message)
        assertEquals("Messages can be up to 2000 characters.", rejected { api.send(sess, "c1", "a".repeat(2001), null) }.message)
        assertTrue(n.seen.isEmpty())
        api.send(sess, "c1", "a".repeat(2000), null)
        assertEquals(1, n.seen.size)
    }

    @Test fun serverRulesComeBackAsTheServersOwnSentence() {
        val n = Net3 { HttpResponse(400, """{"message":"You are sending messages too quickly.","code":"P0001"}""") }
        assertEquals("You are sending messages too quickly.", rejected { ChatApi(n.rest).send(sess, "c1", "hi", null) }.message)
    }

    @Test fun editOnlyTouchesTheMembersOwnMessageAndContent() {
        val n = Net3 { HttpResponse(200, "[$row]") }
        ChatApi(n.rest).edit(sess, 7, " new ")
        assertEquals("PATCH", n.last.method)
        assertTrue(n.last.url.contains("messages?id=eq.7&author_id=eq.$ME&select="))
        assertEquals(setOf("content"), n.bodyJson().keys)

        val none = Net3 { HttpResponse(200, "[]") }
        assertEquals("You can only edit your own messages.", rejected { ChatApi(none.rest).edit(sess, 7, "x") }.message)
    }

    @Test fun deleteMustReallyRemoveARow() {
        val ok = Net3 { HttpResponse(200, """[{"id":7}]""") }
        ChatApi(ok.rest).delete(sess, 7)
        assertEquals("DELETE", ok.last.method)
        assertTrue(ok.last.url.contains("messages?id=eq.7&select=id"))
        val hidden = Net3 { HttpResponse(200, "[]") }
        assertEquals("You can't delete that message.", rejected { ChatApi(hidden.rest).delete(sess, 7) }.message)
    }

    @Test fun peopleAreFetchedInBatchesWithoutDuplicates() {
        val ids = (1..120).map { "00000000-0000-0000-0000-%012d".format(it) } + "00000000-0000-0000-0000-000000000001"
        val n = Net3 { HttpResponse(200, "[]") }
        ChatApi(n.rest).people(sess, ids)
        assertEquals(3, n.seen.size)
        assertEquals(120, n.seen.sumOf { r -> r.url.substringAfter("id=in.(").substringBefore(")").split(",").size })
        assertTrue(ChatApi(n.rest).people(sess, emptyList()).isEmpty())
        val named = Net3 { HttpResponse(200, """[{"id":"u1","username":"bob","display_name":"Bob","avatar_url":null}]""") }
        assertEquals("Bob", ChatApi(named.rest).people(sess, listOf("u1"))["u1"]!!.displayName)
    }

    @Test fun theKeyNeverTravelsInTheAuthorizationHeader() {
        val n = Net3 { HttpResponse(200, "[]") }
        ChatApi(n.rest).latest(sess, "c1")
        assertEquals(PUB_KEY, n.last.headers["apikey"])
        assertFalse(n.last.headers["Authorization"]!!.contains(PUB_KEY))
    }

    @Test fun messageRules() {
        assertEquals("hi", MessageRules.clean("  hi "))
        assertNull(MessageRules.clean("   "))
        assertNull(MessageRules.clean("a".repeat(2001)))
        assertNotNull(MessageRules.clean("a".repeat(2000)))
    }
}

class TimelineTest {
    private val utc = ZoneId.of("UTC")
    private fun shape(list: List<ChatMessage>) = Timeline.groupMessages(list, utc).map { Triple(it.key, it.newDay != null, it.messages.map { m -> m.id }) }

    private fun ids(list: List<ChatMessage>) = list.map { it.id }
    private fun m(id: Long, text: String = "x") = msg(id, "a", "2026-12-14T09:00:00+00:00", text)

    @Test fun reconcileDropsAMessageDeletedByOthersEvenTheNewestOne() {
        // On screen: 1..5. The server now has 1..4 (5 was deleted by a moderator). Nothing newer was sent meanwhile.
        val now = listOf(m(1), m(2), m(3), m(4), m(5))
        val fresh = listOf(m(1), m(2), m(3), m(4))
        assertEquals(listOf(1L, 2L, 3L, 4L), ids(Timeline.reconcile(now, fresh, newestAtRequest = 5)))
    }

    @Test fun reconcileTakesEditsFromTheFreshPage() {
        val out = Timeline.reconcile(listOf(m(1, "old"), m(2)), listOf(m(1, "new"), m(2)), newestAtRequest = 2)
        assertEquals(listOf("new", "x"), out.map { it.content })
    }

    @Test fun reconcileKeepsHistoryTheMemberScrolledBackToAndMessagesSentDuringTheRequest() {
        // 1..3 are older history, 10..12 the newest page, 13 was sent by this member while the request was in flight.
        val now = listOf(m(1), m(2), m(3), m(10), m(11), m(12), m(13))
        val fresh = listOf(m(10), m(11), m(12))
        assertEquals(listOf(1L, 2L, 3L, 10L, 11L, 12L, 13L), ids(Timeline.reconcile(now, fresh, newestAtRequest = 12)))
    }

    @Test fun reconcileAddsMessagesTheMemberHasNotSeenYet() {
        assertEquals(listOf(1L, 2L, 3L), ids(Timeline.reconcile(listOf(m(1), m(2)), listOf(m(1), m(2), m(3)), newestAtRequest = 2)))
    }

    @Test fun reconcileOnAnEmptiedChannelClearsEverythingButWhatIsNewerThanTheRequest() {
        assertEquals(emptyList<Long>(), ids(Timeline.reconcile(listOf(m(1), m(2)), emptyList(), newestAtRequest = 2)))
        assertEquals(listOf(3L), ids(Timeline.reconcile(listOf(m(1), m(2), m(3)), emptyList(), newestAtRequest = 2)))
    }

    // Expected values come from running groupMessages in src/lib/chat.ts under Node with TZ=UTC.
    @Test fun groupsLikeTheWebsite() {
        assertEquals(listOf(Triple("1", true, listOf(1L, 2L, 3L))), shape(listOf(
            msg(1, "a", "2026-12-14T09:00:00+00:00"), msg(2, "a", "2026-12-14T09:04:59+00:00"), msg(3, "a", "2026-12-14T09:09:58+00:00"))))
        assertEquals(listOf(Triple("1", true, listOf(1L)), Triple("2", false, listOf(2L))), shape(listOf(
            msg(1, "a", "2026-12-14T09:00:00+00:00"), msg(2, "a", "2026-12-14T09:05:00+00:00"))))
        assertEquals(listOf(Triple("1", true, listOf(1L)), Triple("2", false, listOf(2L)), Triple("3", false, listOf(3L))), shape(listOf(
            msg(1, "a", "2026-12-14T09:00:00+00:00"), msg(2, "b", "2026-12-14T09:00:10+00:00"), msg(3, "a", "2026-12-14T09:00:20+00:00"))))
        assertEquals(listOf(Triple("1", true, listOf(1L)), Triple("2", true, listOf(2L, 3L))), shape(listOf(
            msg(1, "a", "2026-12-14T23:59:00+00:00"), msg(2, "a", "2026-12-15T00:00:30+00:00"), msg(3, "a", "2026-12-15T00:01:00+00:00"))))
        assertEquals(listOf(Triple("1", true, listOf(1L, 2L))), shape(listOf(
            msg(1, "a", "2026-12-14T09:00:00.123456+00:00"), msg(2, "a", "2026-12-14T09:00:01.654321+00:00"))))
        assertTrue(shape(emptyList()).isEmpty())
    }

    @Test fun theDayDependsOnTheMembersTimeZone() {
        // 15:59:00Z and 16:00:30Z are 90 seconds apart. In UTC that is one day; in Manila (UTC+8) it crosses midnight.
        val split = listOf(msg(1, "a", "2026-12-14T15:59:00+00:00"), msg(2, "a", "2026-12-14T16:00:30+00:00"))
        assertEquals(1, Timeline.groupMessages(split, ZoneId.of("UTC")).size)
        val manila = Timeline.groupMessages(split, ZoneId.of("Asia/Manila"))
        assertEquals(2, manila.size)
        assertEquals(LocalDate.of(2026, 12, 14), manila[0].newDay)
        assertEquals(LocalDate.of(2026, 12, 15), manila[1].newDay)
    }

    @Test fun mergeDedupesOrdersAndLetsEditsWin() {
        val a = msg(1, "a", "2026-12-14T09:00:00+00:00", "one")
        val b = msg(2, "a", "2026-12-14T09:00:01+00:00", "two")
        val merged = Timeline.merge(listOf(b, a), listOf(b.copy(content = "two edited"), msg(3, "a", "2026-12-14T09:00:02+00:00")))
        assertEquals(listOf(1L, 2L, 3L), merged.map { it.id })
        assertEquals("two edited", merged[1].content)
        val same = listOf(a)
        assertTrue(Timeline.merge(same, emptyList()) === same)
    }

    @Test fun dayLabels() {
        val today = LocalDate.of(2026, 12, 14)
        val fmt = { d: LocalDate -> "D:$d" }
        assertEquals("Today", Timeline.dayLabel(today, today, fmt))
        assertEquals("Yesterday", Timeline.dayLabel(today.minusDays(1), today, fmt))
        assertEquals("D:2026-12-12", Timeline.dayLabel(today.minusDays(2), today, fmt))
    }

    @Test fun anUnreadableTimestampDoesNotCrash() {
        assertEquals(Instant.EPOCH, Timeline.instant("garbage"))
        assertEquals(1, Timeline.groupMessages(listOf(msg(1, "a", "garbage")), utc).size)
    }
}

class TimestampsTest {
    @Test fun parsesEveryShapePostgrestSends() {
        val expected = Instant.parse("2026-12-14T09:13:00Z")
        assertEquals(expected, Timestamps.parse("2026-12-14T09:13:00Z"))
        assertEquals(expected, Timestamps.parse("2026-12-14T09:13:00+00:00"))
        assertEquals(expected, Timestamps.parse("2026-12-14T17:13:00+08:00"))
        assertEquals(expected.plusNanos(123_456_000), Timestamps.parse("2026-12-14T09:13:00.123456+00:00"))
        assertNull(Timestamps.parse("yesterday"))
        assertNull(Timestamps.parse(""))
    }
}

class LinkSplitterTest {
    private fun split(t: String) = LinkSplitter.split(t)

    // Expected values come from running splitLinks in src/lib/chat.ts under Node.
    @Test fun matchesTheWebsite() {
        assertEquals(listOf(TextPart("see "), TextPart("https://a.com/x", "https://a.com/x"), TextPart("."), TextPart(" then")), split("see https://a.com/x. then"))
        assertEquals(
            listOf(TextPart("("), TextPart("https://a.com/b", "https://a.com/b"), TextPart(")"), TextPart(" and "),
                TextPart("http://c.org/p?q=1", "http://c.org/p?q=1"), TextPart(","), TextPart(" ok!")),
            split("(https://a.com/b) and http://c.org/p?q=1, ok!"),
        )
        assertEquals(listOf(TextPart("no links here")), split("no links here"))
        assertEquals(listOf(TextPart("https://a.com/path", "https://a.com/path"), TextPart(")]}.")), split("https://a.com/path)]}."))
        assertEquals(
            listOf(TextPart("two "), TextPart("https://one.io", "https://one.io"), TextPart(" "), TextPart("https://two.io", "https://two.io"), TextPart("!")),
            split("two https://one.io https://two.io!"),
        )
        assertEquals(listOf(TextPart("HTTPS://UPPER.COM/X", "HTTPS://UPPER.COM/X")), split("HTTPS://UPPER.COM/X"))
    }

    @Test fun onlyHttpAndHttpsBecomeLinks() {
        assertTrue(split("ftp://nope.com and javascript:alert(1)").all { it.href == null })
        assertEquals(listOf(TextPart("ftp://nope.com and javascript:alert(1)")), split("ftp://nope.com and javascript:alert(1)"))
    }
}
