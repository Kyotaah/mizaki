package com.mizaki.app.ui

import com.mizaki.app.core.auth.AuthApi
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.auth.SessionStorage
import com.mizaki.app.core.data.ChatApi
import com.mizaki.app.core.data.RestClient
import com.mizaki.app.core.data.ServersApi
import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpRequest
import com.mizaki.app.core.http.HttpResponse
import com.mizaki.app.core.http.NetworkException
import com.mizaki.app.ui.servers.ChatViewModel
import com.mizaki.app.ui.servers.ServersViewModel
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

private const val ME = "11111111-1111-1111-1111-111111111111"
private const val OTHER = "22222222-2222-2222-2222-222222222222"
private const val KEY = "sb_publishable_kkkkkkkkkkkkkkkkkkkk"

/** A tiny in-memory MIZAKI: just enough of the REST API for the view models to talk to. */
private class Backend {
    class Msg(val id: Long, val author: String, var text: String, val replyTo: Long? = null)

    var owner = OTHER
    var roleCanDelete = false
    var offline = false
    var denyDelete = false
    var isMember = true
    var joinResponse = HttpResponse(200, "\"s1\"")
    val messages = mutableMapOf("c1" to mutableListOf<Msg>(), "c2" to mutableListOf<Msg>())
    val requests = mutableListOf<HttpRequest>()
    private var nextId = 100L

    fun add(channel: String, author: String, text: String): Msg = Msg(nextId++, author, text).also { messages.getValue(channel).add(it) }

    private fun row(channel: String, m: Msg, edited: Boolean = false): String {
        val minute = "%02d".format(m.id % 60)
        val edit = if (edited) "\"2026-12-14T10:00:00+00:00\"" else "null"
        return """{"id":${m.id},"channel_id":"$channel","server_id":"s1","author_id":"${m.author}","content":${JsonPrimitive(m.text)},""" +
            """"reply_to":${m.replyTo ?: "null"},"attachments":[],"created_at":"2026-12-14T09:$minute:00+00:00","edited_at":$edit}"""
    }

    fun handle(r: HttpRequest): HttpResponse {
        requests += r
        if (offline) throw NetworkException(IOException("offline"))
        val path = r.url.substringAfter("/rest/v1/")
        val table = path.substringBefore('?')
        val q = path.substringAfter('?', "")
        fun param(name: String) = q.split('&').firstOrNull { it.startsWith("$name=") }?.substringAfter('=')
        return when {
            table == "servers" -> HttpResponse(200, """[{"id":"s1","name":"Obby","description":"d","icon_url":null,"owner_id":"$owner","is_public":true,"invite_code":"abc","created_at":"2026-12-01T00:00:00+00:00"}]""")
            table == "channels" -> HttpResponse(200, """[{"id":"c1","server_id":"s1","name":"general","topic":"Hello","position":0,"slowmode_seconds":0},{"id":"c2","server_id":"s1","name":"memes","topic":"","position":1,"slowmode_seconds":0}]""")
            table == "server_members" && r.method == "DELETE" ->
                if (isMember) { isMember = false; HttpResponse(200, """[{"user_id":"$ME"}]""") } else HttpResponse(200, "[]")
            table == "server_members" && param("user_id") != null -> HttpResponse(200, if (isMember) """[{"server_id":"s1"}]""" else "[]")
            table == "server_members" -> HttpResponse(200, """[{"server_id":"s1","user_id":"$ME","role_id":"r1","joined_at":"2026-12-01T00:00:00+00:00","nickname":null,"timed_out_until":null},""" +
                """{"server_id":"s1","user_id":"$OTHER","role_id":null,"joined_at":"2026-12-01T00:00:00+00:00","nickname":"Boss","timed_out_until":null}]""")
            table == "server_roles" -> HttpResponse(200, """[{"id":"r1","server_id":"s1","name":"Mod","color":"#fff","position":1,"is_default":false,"can_delete_messages":$roleCanDelete,"can_manage_server":false}]""")
            table == "profiles" -> HttpResponse(200, """[{"id":"$ME","username":"me","display_name":"Me","avatar_url":null},{"id":"$OTHER","username":"other","display_name":"Other","avatar_url":null}]""")
            table == "rpc/create_server" -> HttpResponse(200, "\"new-server\"")
            table == "rpc/join_server" -> joinResponse
            table == "messages" && r.method == "GET" -> {
                val channel = param("channel_id")!!.removePrefix("eq.")
                val all = messages.getValue(channel).sortedBy { it.id }
                val after = param("id")?.takeIf { it.startsWith("gt.") }?.removePrefix("gt.")?.toLong()
                // Newest page first when asked with order=id.desc, like the real API.
                val rows = if (after != null) all.filter { it.id > after } else all.takeLast(50).asReversed()
                HttpResponse(200, "[" + rows.joinToString(",") { row(channel, it) } + "]")
            }
            table == "messages" && r.method == "POST" -> {
                val body = Json.parseToJsonElement(r.body!!).jsonObject
                val channel = body.getValue("channel_id").jsonPrimitive.content
                val reply = body["reply_to"]?.jsonPrimitive?.content?.toLongOrNull()
                val m = Msg(nextId++, body.getValue("author_id").jsonPrimitive.content, body.getValue("content").jsonPrimitive.content, reply)
                messages.getValue(channel).add(m)
                HttpResponse(201, "[" + row(channel, m) + "]")
            }
            table == "messages" && r.method == "PATCH" -> {
                val id = param("id")!!.removePrefix("eq.").toLong()
                val body = Json.parseToJsonElement(r.body!!).jsonObject
                val (channel, m) = messages.entries.firstNotNullOf { (ch, list) -> list.firstOrNull { it.id == id }?.let { ch to it } }
                m.text = body.getValue("content").jsonPrimitive.content
                HttpResponse(200, "[" + row(channel, m, edited = true) + "]")
            }
            table == "messages" && r.method == "DELETE" -> {
                val id = param("id")!!.removePrefix("eq.").toLong()
                if (denyDelete) HttpResponse(200, "[]")
                else {
                    messages.values.forEach { list -> list.removeAll { it.id == id } }
                    HttpResponse(200, """[{"id":$id}]""")
                }
            }
            else -> HttpResponse(404, "{}")
        }
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class ChatViewModelTest {
    private class MemStorage(var value: Session?) : SessionStorage {
        override fun load() = value
        override fun save(session: Session) { value = session }
        override fun clear() { value = null }
    }

    private val dispatcher = UnconfinedTestDispatcher()
    private val backend = Backend()

    @Before fun setUp() { Dispatchers.setMain(dispatcher) }
    @After fun tearDown() { Dispatchers.resetMain() }

    private class Wiring(val auth: AuthRepository, val rest: RestClient)

    private suspend fun wiring(http: Http = Http { backend.handle(it) }): Wiring {
        val session = Session("TOKEN", "R", 9_999_999_999, ME, "a@b.co")
        val auth = AuthRepository(AuthApi("https://x.supabase.co", KEY, http, "https://w.test/v"), MemStorage(session), { 100 }, dispatcher)
        auth.restore()
        return Wiring(auth, RestClient("https://x.supabase.co", KEY, "https://w.test", http))
    }

    private suspend fun chatVm(): ChatViewModel {
        val w = wiring()
        return ChatViewModel(w.auth, ServersApi(w.rest), ChatApi(w.rest), "s1", ME, dispatcher)
    }

    private suspend fun serversVm(): ServersViewModel {
        val w = wiring()
        return ServersViewModel(w.auth, ServersApi(w.rest), dispatcher)
    }

    // ---- chat ----

    @Test fun opensTheFirstChannelWithHistoryAndNames() = runTest {
        backend.add("c1", OTHER, "first"); backend.add("c1", ME, "second")
        val ui = chatVm().state.value
        assertFalse(ui.loading)
        assertEquals("Obby", ui.server?.name)
        assertEquals("c1", ui.channelId)
        assertEquals(listOf("first", "second"), ui.messages.map { it.content })
        assertEquals("Boss", ui.nameOf(OTHER)) // the nickname in this server wins
        assertEquals("Me", ui.nameOf(ME))
        assertEquals("Member", ui.nameOf("someone-unknown"))
        assertFalse(ui.hasOlder)
    }

    @Test fun onlyTheOwnerOrADeleteRoleCanModerate() = runTest {
        assertFalse(chatVm().state.value.canModerate)
        backend.roleCanDelete = true
        assertTrue(chatVm().state.value.canModerate)
        backend.roleCanDelete = false; backend.owner = ME
        assertTrue(chatVm().state.value.canModerate)
    }

    @Test fun pollBringsNewMessagesAndAsksOnlyForNewerOnes() = runTest {
        val first = backend.add("c1", OTHER, "hi")
        val v = chatVm()
        backend.add("c1", OTHER, "later")
        v.poll()
        assertEquals(listOf("hi", "later"), v.state.value.messages.map { it.content })
        assertTrue(backend.requests.last { it.url.contains("/messages?") }.url.contains("id=gt.${first.id}"))
        v.poll() // nothing new: no duplicates
        assertEquals(2, v.state.value.messages.size)
    }

    @Test fun everyFifthPollRereadsTheWindowSoDeletionsAndEditsByOthersAppear() = runTest {
        val a = backend.add("c1", OTHER, "keep"); val b = backend.add("c1", OTHER, "remove me")
        val v = chatVm()
        backend.messages.getValue("c1").removeAll { it.id == b.id } // the newest message is deleted by someone else
        backend.messages.getValue("c1")[0].text = "keep (edited elsewhere)"
        repeat(4) { v.poll() }
        assertEquals(2, v.state.value.messages.size) // an id-cursor poll cannot see a deletion
        v.poll()
        assertEquals(listOf("keep (edited elsewhere)"), v.state.value.messages.map { it.content })
        assertEquals(a.id, v.state.value.messages.single().id)
    }

    @Test fun twoFailedPollsShowOfflineAndARecoveryClearsIt() = runTest {
        val v = chatVm()
        backend.offline = true
        v.poll(); assertFalse(v.state.value.offline)
        v.poll(); assertTrue(v.state.value.offline)
        backend.offline = false
        v.poll(); assertFalse(v.state.value.offline)
    }

    @Test fun switchingChannelStartsFreshAndKeepsNothingFromTheLast() = runTest {
        backend.add("c1", OTHER, "in general"); backend.add("c2", OTHER, "in memes")
        val v = chatVm()
        v.startReply(v.state.value.messages.single()); v.setDraft("half written")
        v.openChannel("c2")
        val ui = v.state.value
        assertEquals("c2", ui.channelId)
        assertEquals(listOf("in memes"), ui.messages.map { it.content })
        assertNull(ui.replyTo); assertEquals("", ui.draft)
    }

    @Test fun sendTrimsClearsTheComposerAndShowsTheMessageOnce() = runTest {
        val target = backend.add("c1", OTHER, "question")
        val v = chatVm()
        v.startReply(v.state.value.messages.single())
        v.setDraft("  answer  ")
        v.submit()
        val ui = v.state.value
        assertFalse(ui.sending); assertEquals("", ui.draft); assertNull(ui.replyTo)
        assertEquals(listOf("question", "answer"), ui.messages.map { it.content })
        assertEquals(target.id, ui.messages.last().replyTo)
        v.poll() // the poll finds the same message: still one copy
        assertEquals(2, v.state.value.messages.size)
    }

    @Test fun anEmptyDraftIsRefusedWithoutARequest() = runTest {
        val v = chatVm()
        val before = backend.requests.size
        v.setDraft("   "); v.submit()
        assertEquals("Write a message first.", v.state.value.notice?.text)
        assertEquals(before, backend.requests.size)
    }

    @Test fun aFailedSendKeepsTheDraftAndWarnsAgainstBlindRetries() = runTest {
        val v = chatVm()
        v.setDraft("important")
        backend.offline = true
        v.submit()
        val ui = v.state.value
        assertEquals("important", ui.draft)
        assertFalse(ui.sending)
        assertTrue(ui.notice!!.error)
        assertTrue(ui.notice!!.text.contains("before sending it again"))
    }

    @Test fun editReplacesTheTextAndMarksItEdited() = runTest {
        backend.add("c1", ME, "typo")
        val v = chatVm()
        v.startEdit(v.state.value.messages.single())
        assertEquals("typo", v.state.value.draft)
        v.setDraft("fixed"); v.submit()
        val m = v.state.value.messages.single()
        assertEquals("fixed", m.content)
        assertNotNull(m.editedAt)
        assertNull(v.state.value.editing); assertEquals("", v.state.value.draft)
    }

    @Test fun cancellingAnEditDiscardsTheEditedText() = runTest {
        backend.add("c1", ME, "original")
        val v = chatVm()
        v.startEdit(v.state.value.messages.single())
        v.setDraft("changed my mind")
        v.cancelComposerMode()
        assertNull(v.state.value.editing); assertEquals("", v.state.value.draft)
    }

    @Test fun deleteRemovesTheMessageOnlyWhenTheServerReallyDidIt() = runTest {
        backend.add("c1", ME, "bye")
        val v = chatVm()
        backend.denyDelete = true
        v.delete(v.state.value.messages.single())
        assertEquals(1, v.state.value.messages.size)
        assertEquals("You can't delete that message.", v.state.value.notice?.text)
        backend.denyDelete = false
        v.delete(v.state.value.messages.single())
        assertTrue(v.state.value.messages.isEmpty())
    }

    @Test fun aServerThatCannotBeFoundShowsAClearErrorNotACrash() = runTest {
        val w = wiring(Http { r -> if (r.url.contains("/servers?")) HttpResponse(200, "[]") else backend.handle(r) })
        val v = ChatViewModel(w.auth, ServersApi(w.rest), ChatApi(w.rest), "gone", ME, dispatcher)
        assertEquals("MIZAKI couldn't find that.", v.state.value.loadError)
        assertFalse(v.state.value.loading)
    }

    // ---- servers list ----

    @Test fun serversListShowsMineAndHidesJoinedOnesFromDiscover() = runTest {
        val ui = serversVm().state.value
        assertEquals(listOf("Obby"), ui.mine.map { it.name })
        assertTrue("a server I am in is not offered again", ui.discoverable.isEmpty())
    }

    @Test fun creatingAServerChecksTheNameFirstAndSendsNothingWhenItIsTooShort() = runTest {
        val v = serversVm()
        val before = backend.requests.size
        var opened: String? = null
        v.create("A", "", true) { opened = it }
        assertEquals("A server name needs at least 2 characters.", v.state.value.message?.text)
        assertNull(opened)
        assertEquals(before, backend.requests.size)
    }

    @Test fun creatingAServerOpensItAndRefreshesTheList() = runTest {
        val v = serversVm()
        var opened: String? = null
        v.create("Obby Hub", "for obbies", true) { opened = it }
        assertEquals("new-server", opened)
        assertEquals("Server created.", v.state.value.message?.text)
        assertTrue(v.state.value.busy.isEmpty())
    }

    @Test fun joiningAServerYouAreAlreadyInSaysSo() = runTest {
        backend.joinResponse = HttpResponse(409, """{"code":"23505","message":"duplicate key value violates unique constraint"}""")
        val v = serversVm()
        var opened: String? = null
        v.join("https://mizaki.mizaki.workers.dev/join/ABC?utm=x") { opened = it }
        assertEquals("You are already in that server.", v.state.value.message?.text)
        assertTrue(v.state.value.message!!.error)
        assertNull(opened)
        // the code was cleaned before it was sent
        assertTrue(backend.requests.last { it.url.contains("rpc/join_server") }.body!!.contains("\"p_invite\":\"abc\""))
    }

    @Test fun leavingRemovesTheServerFromMyList() = runTest {
        val v = serversVm()
        v.leave(v.state.value.mine.single())
        assertEquals("You left Obby.", v.state.value.message?.text)
        assertTrue(v.state.value.mine.isEmpty())
        assertTrue(v.state.value.busy.isEmpty())
    }

    @Test fun leavingAServerYouAreNotInIsReportedNotHidden() = runTest {
        val v = serversVm()
        val server = v.state.value.mine.single()
        backend.isMember = false
        v.leave(server)
        assertEquals("You aren't a member of that server.", v.state.value.message?.text)
        assertTrue(v.state.value.message!!.error)
    }
}
