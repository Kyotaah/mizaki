#!/bin/bash
# Behaviour tests for 20261214000000_blocks.sql. Run against a scratch database that already has every
# migration in supabase/migrations applied (never against production). Set PSQL to your connection, for example:
#   PSQL="psql -h /path/to/socket -p 54329 -U postgres -d mz -tA" ./blocks.test.sh
PSQL=${PSQL:-"psql -h /home/claude/pgtest/sock -p 54329 -U postgres -d mz -tA"}
DIR=$(cd "$(dirname "$0")" && pwd)
A=aaaaaaaa-0000-0000-0000-000000000001
B=bbbbbbbb-0000-0000-0000-000000000002
C=cccccccc-0000-0000-0000-000000000003
pass=0; fail=0
as_user() { local uid=$1 role=$2 sql=$3
  $PSQL -c "begin; set local role $role; set local request.jwt.claim.sub = '$uid'; $sql; commit;" 2>&1 | grep -vE '^(BEGIN|SET|COMMIT|ROLLBACK)$'; }
su_() { $PSQL -c "$1" 2>&1 | grep -vE '^(BEGIN|SET|COMMIT|ROLLBACK|INSERT 0 [0-9]+|UPDATE [0-9]+|DELETE [0-9]+)$'; }
good() { echo "PASS  $1"; pass=$((pass+1)); }
bad()  { echo "FAIL  $1 :: $2"; fail=$((fail+1)); }
ok()   { if echo "$2" | grep -qiE 'error|denied'; then bad "$1" "$2"; else good "$1"; fi; }
deny() { if echo "$2" | grep -qiE "error|denied|violates" && { [ -z "${3:-}" ] || echo "$2" | grep -qi "$3"; }; then good "$1 (blocked)"; else bad "$1 (should be blocked)" "$2"; fi; }
eq()   { if [ "$2" = "$3" ]; then good "$1"; else bad "$1" "expected '$3' got '$2'"; fi; }

# This script TRUNCATES auth.users and applies then rolls back the migration. Refuse anything that does not look like a scratch database.
dbname=$($PSQL -c "select current_database()" 2>/dev/null | head -1)
users=$($PSQL -c "select count(*) from auth.users" 2>/dev/null | head -1)
case "$dbname" in mz|mz_*|scratch*|test*) ;; *) echo "REFUSING: database '$dbname' is not a scratch database (name must start with mz, scratch or test)."; exit 2;; esac
if [ "${users:-999}" -gt 20 ]; then echo "REFUSING: $users users found, this does not look like a scratch database."; exit 2; fi
$PSQL -v ON_ERROR_STOP=1 -q -f "$DIR/20261214000000_blocks_rollback.sql" >/dev/null 2>&1
echo "--- apply (twice, to prove it is idempotent)"
out=$($PSQL -v ON_ERROR_STOP=1 -q -f "$DIR/20261214000000_blocks.sql" 2>&1); ok "first apply" "$out"
out=$($PSQL -v ON_ERROR_STOP=1 -q -f "$DIR/20261214000000_blocks.sql" 2>&1); ok "second apply" "$out"

su_ "truncate auth.users cascade;
insert into auth.users (id,email) values ('$A','a@x'),('$B','b@x'),('$C','c@x');
insert into public.profiles (id,username,display_name) values ('$A','alice','Alice'),('$B','bob','Bob'),('$C','carol','Carol');
insert into public.friendships (requester_id,addressee_id,status,accepted_at) values ('$A','$B','accepted',now());
insert into public.friendships (requester_id,addressee_id,status) values ('$C','$A','pending');" >/dev/null
CONV=$(as_user $A authenticated "select public.create_direct_message('$B')" | head -1)
CONV_C=$(as_user $A authenticated "select public.create_direct_message('$C')" | head -1)
as_user $A authenticated "insert into public.dm_messages (conversation_id,author_id,content) values ('$CONV','$A','before the block')" >/dev/null

echo "--- table access"
out=$(as_user $A authenticated "insert into public.blocks (blocker_id,blocked_id) values ('$A','$B')"); deny "members cannot insert into blocks directly" "$out" "permission denied"
out=$(as_user $A anon "select * from public.blocks"); deny "anon cannot read blocks" "$out" "permission denied"
out=$(as_user $A anon "select public.block_member('$B')"); deny "anon cannot call block_member" "$out" "permission denied"
out=$(as_user $A authenticated "select public.blocked_between('$A','$B')"); deny "members cannot call the helper" "$out" "permission denied"
out=$($PSQL -c "begin; set local role authenticated; select public.block_member('$B'); commit;" 2>&1); deny "block_member needs a signed-in user" "$out" "sign in"

echo "--- block_member"
out=$(as_user $A authenticated "select public.block_member('$A')"); deny "cannot block yourself" "$out" "another member"
out=$(as_user $A authenticated "select public.block_member('dddddddd-0000-0000-0000-000000000004')"); deny "cannot block someone who does not exist" "$out" "could not be found"
out=$(as_user $A authenticated "select public.block_member('$B')"); ok "A blocks B" "$out"
out=$(as_user $A authenticated "select public.block_member('$B')"); ok "blocking twice is fine" "$out"
eq "still one row" "$(su_ "select count(*) from public.blocks")" "1"
eq "A sees their own block" "$(as_user $A authenticated "select count(*) from public.blocks" | head -1)" "1"
eq "B cannot see that A blocked them" "$(as_user $B authenticated "select count(*) from public.blocks" | head -1)" "0"
eq "the friendship with B is gone" "$(su_ "select count(*) from public.friendships where '$B' in (requester_id,addressee_id)")" "0"
eq "A's other request (from C) is untouched" "$(su_ "select count(*) from public.friendships where requester_id='$C'")" "1"

echo "--- friend requests"
out=$(as_user $B authenticated "insert into public.friendships (requester_id,addressee_id) values ('$B','$A')"); deny "B cannot send A a request" "$out" "can't be added"
out=$(as_user $A authenticated "insert into public.friendships (requester_id,addressee_id) values ('$A','$B')"); deny "A cannot send B a request while blocking" "$out" "can't be added"
eq "the refusal says the same thing to both sides" "$(as_user $B authenticated "insert into public.friendships (requester_id,addressee_id) values ('$B','$A')" | grep -o "can't be added right now")" "$(as_user $A authenticated "insert into public.friendships (requester_id,addressee_id) values ('$A','$B')" | grep -o "can't be added right now")"

echo "--- direct messages"
out=$(as_user $A authenticated "insert into public.dm_messages (conversation_id,author_id,content) values ('$CONV','$A','hi')"); deny "A cannot message B" "$out" "couldn't be sent"
out=$(as_user $B authenticated "insert into public.dm_messages (conversation_id,author_id,content) values ('$CONV','$B','hi')"); deny "B cannot message A" "$out" "couldn't be sent"
eq "old messages are kept" "$(su_ "select count(*) from public.dm_messages where conversation_id='$CONV'")" "1"
out=$(as_user $A authenticated "insert into public.dm_messages (conversation_id,author_id,content) values ('$CONV_C','$A','hello C')"); ok "A can still message C" "$out"
su_ "update public.dm_conversations set is_group = true where id = '$CONV'" >/dev/null
out=$(as_user $A authenticated "insert into public.dm_messages (conversation_id,author_id,content) values ('$CONV','$A','group')"); ok "group conversations are not affected" "$out"
su_ "update public.dm_conversations set is_group = false where id = '$CONV'" >/dev/null

echo "--- unblocking"
out=$(as_user $B authenticated "delete from public.blocks where blocker_id='$A'"); good "B's delete attempt runs"
eq "B cannot remove A's block" "$(su_ "select count(*) from public.blocks")" "1"
out=$(as_user $A authenticated "delete from public.blocks where blocked_id='$B'"); ok "A unblocks B" "$out"
eq "no blocks left" "$(su_ "select count(*) from public.blocks")" "0"
out=$(as_user $B authenticated "insert into public.dm_messages (conversation_id,author_id,content) values ('$CONV','$B','back again')"); ok "B can message A again" "$out"
out=$(as_user $B authenticated "insert into public.friendships (requester_id,addressee_id) values ('$B','$A')"); ok "B can send a request again" "$out"

echo "--- cleanup and rollback"
CONV_BC=$(as_user $B authenticated "select public.create_direct_message('$C')" | head -1)
as_user $A authenticated "select public.block_member('$C')" >/dev/null
su_ "delete from auth.users where id='$A'" >/dev/null
eq "deleting a user removes their blocks" "$(su_ "select count(*) from public.blocks")" "0"
out=$($PSQL -v ON_ERROR_STOP=1 -q -f "$DIR/20261214000000_blocks_rollback.sql" 2>&1); ok "rollback runs" "$out"
eq "rollback removes the table" "$(su_ "select to_regclass('public.blocks') is null")" "t"
eq "rollback removes both triggers" "$(su_ "select count(*) from pg_trigger where tgname in ('friendships_refuse_blocked','dm_messages_refuse_blocked')")" "0"
# (deleting user A above also removed the conversations A created, so use B and C's own conversation)
out=$(as_user $B authenticated "insert into public.dm_messages (conversation_id,author_id,content) values ('$CONV_BC','$B','after rollback')"); ok "messages still work after rollback" "$out"
out=$(as_user $C authenticated "insert into public.friendships (requester_id,addressee_id) values ('$C','$B')"); ok "friend requests still work after rollback" "$out"
out=$($PSQL -v ON_ERROR_STOP=1 -q -f "$DIR/20261214000000_blocks_rollback.sql" 2>&1); ok "rollback is repeatable" "$out"

echo; echo "passed $pass, failed $fail"; [ "$fail" = 0 ]
