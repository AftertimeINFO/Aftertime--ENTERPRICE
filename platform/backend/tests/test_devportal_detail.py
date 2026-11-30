import json

import httpx

from app.plugins.builtin.devportal.backend import B24Client, task_comments


def client(answers):
    def handle(request: httpx.Request) -> httpx.Response:
        method = request.url.path.rsplit("/", 1)[-1].removesuffix(".json")
        answer = answers[method]
        return httpx.Response(200, json=answer(json.loads(request.content or b"{}")) if callable(answer) else answer)
    return B24Client("https://b24.test/rest/1/code/", transport=httpx.MockTransport(handle))


def test_chat_comments_oldest_first_with_authors():
    b24 = client({"im.dialog.messages.get": {"result": {
        "messages": [{"id": 12, "author_id": 5, "date": "2026-11-29T10:00:00", "text": "друге"},
                     {"id": 10, "author_id": 0, "date": "2026-11-28T10:00:00", "text": "створено"}],
        "users": [{"id": 5, "name": "Іван"}]}}})
    rows, source, problem = task_comments(b24, 7, 99)
    assert (source, problem) == ("chat", "")
    assert [(row["id"], row["author"], row["system"]) for row in rows] == [(10, "система", True), (12, "Іван", False)]


def test_old_tasks_and_chat_without_rights_fall_back_to_comment_items():
    b24 = client({"im.dialog.messages.get": {"error": "insufficient_scope", "error_description": "im"},
                  "task.commentitem.getlist": lambda body: {"result": [
                      {"ID": "3", "AUTHOR_ID": "5", "AUTHOR_NAME": "Іван", "POST_DATE": "2026-11-29", "POST_MESSAGE": f"#{body['TASKID']}"}]}})
    rows, source, problem = task_comments(b24, 7, 99)
    assert source == "comments" and "право im" in problem
    assert rows[0]["author"] == "Іван" and rows[0]["text"] == "#7"
    rows, source, problem = task_comments(b24, 8, 0)
    assert (source, problem, rows[0]["text"]) == ("comments", "", "#8")


def test_participants_and_parameters_of_a_task():
    # 0.4.0: task 26089 as Bitrix24 returned it (29.11)
    from app.plugins.builtin.devportal.backend import parameters, participants

    task = {"creator": {"id": "413", "name": "Дмитро Кравченко", "link": "/company/personal/user/413/", "icon": "/upload/a.jpg", "workPosition": "IT"},
            "responsible": {"id": "249", "name": "Костянтин Коваленко", "icon": "/bitrix/images/tasks/default_avatar.png"},
            "accomplicesData": [], "auditorsData": {"269": {"id": "269", "name": "Андрій Сем`янів"}, "668": {"id": "668", "name": "Максим Білий"}},
            "priority": "2", "timeEstimate": "0", "group": {"id": "168", "name": "Прокати"}, "tags": {"187": {"id": 187, "title": "CHANGE"}},
            "changedDate": "2026-11-28T20:21:41+02:00"}
    people = participants(task, "https://x.test")
    assert people["creator"]["icon"] == "https://x.test/upload/a.jpg" and people["creator"]["url"] == "https://x.test/company/personal/user/413/"
    assert people["responsible"]["icon"] == ""  # the default avatar of Bitrix24 is not a picture of the person
    assert [item["name"] for item in people["auditors"]] == ["Андрій Сем`янів", "Максим Білий"] and people["accomplices"] == []
    params = parameters(task)
    assert params["priority"] == "високий" and params["project"] == "Прокати" and params["tags"] == ["CHANGE"]


def test_person_card_with_department_and_manager():
    # 0.5.0: im.user.get + im.department.get (the webhook has «im», not «user»)
    from app.plugins.builtin.devportal.backend import person_view

    users = {413: {"id": 413, "name": "Дмитро Кравченко", "work_position": "IT-адміністратор", "status": "online", "departments": [223],
                   "phones": {"personal_mobile": "380959464023"}, "email": "d@x.test", "birthday": "30-08"},
             668: {"id": 668, "name": "Максим Білий"}}
    b24 = client({"im.user.get": lambda body: {"result": users[int(body["ID"])]},
                  "im.department.get": {"result": [{"id": 223, "name": "Департамент прокатів", "full_name": "Департамент прокатів / Виконавчий директор", "manager_user_id": 668}]}})
    view = person_view(users[413], b24)
    assert view["name"] == "Дмитро Кравченко" and view["status"] == "online" and view["phones"] == {"personal_mobile": "380959464023"}
    assert view["url"] == "https://b24.test/company/personal/user/413/"
    assert view["departments"] == [{"id": 223, "name": "Департамент прокатів", "full_name": "Департамент прокатів / Виконавчий директор",
                                    "manager": {"id": 668, "name": "Максим Білий"}}]

# 0.7.0: the outbox - a message written in Aftertime gets to Bitrix24 once, an earlier attempt is not repeated

def _outbox_client(answers, calls):
    def handle(request: httpx.Request) -> httpx.Response:
        method = request.url.path.rsplit("/", 1)[-1].removesuffix(".json")
        calls.append(method)
        answer = answers[method]
        if isinstance(answer, Exception):
            raise answer
        return httpx.Response(200, json=answer(json.loads(request.content or b"{}")) if callable(answer) else answer)
    return B24Client("https://b24.test/rest/1/code/", transport=httpx.MockTransport(handle))


def test_outbox_message_goes_to_the_task_chat_once():
    from datetime import UTC, datetime

    from app.plugins.builtin.devportal.backend import deliver, outbox_item

    calls = []
    sent = []
    b24 = _outbox_client({"tasks.task.get": {"result": {"task": {"id": "7", "chatId": "99"}}},
                          "im.message.add": lambda body: sent.append(body) or {"result": 501}}, calls)
    now = datetime(2026, 11, 30, 10, 0, tzinfo=UTC)
    item = deliver(b24, outbox_item(7, "Привіт", now), now)
    assert (item["status"], item["b24_id"], item["where"], item["attempts"]) == ("synced", 501, "chat", 1)
    assert sent == [{"DIALOG_ID": "chat99", "MESSAGE": "Привіт"}] and "profile" not in calls


def test_outbox_keeps_a_message_while_bitrix_is_down_and_waits_longer():
    from datetime import UTC, datetime, timedelta

    from app.plugins.builtin.devportal.backend import deliver, outbox_item

    b24 = _outbox_client({"tasks.task.get": httpx.ConnectTimeout("down")}, [])
    now = datetime(2026, 11, 30, 10, 0, tzinfo=UTC)
    item = outbox_item(7, "Привіт", now)
    waits = []
    for _ in range(4):
        item = deliver(b24, item, now)
        waits.append(datetime.fromisoformat(item["next_at"]) - now)
    assert item["status"] == "pending" and "недоступний" in item["error"] and item["attempts"] == 4
    assert waits == [timedelta(seconds=30), timedelta(seconds=60), timedelta(seconds=300), timedelta(seconds=300)]


def test_outbox_retry_finds_the_message_an_unanswered_attempt_left():
    from datetime import UTC, datetime

    from app.plugins.builtin.devportal.backend import deliver, outbox_item

    calls = []
    b24 = _outbox_client({"tasks.task.get": {"result": {"task": {"id": "7", "chatId": "99"}}},
                          "profile": {"result": {"ID": "249"}},
                          "im.dialog.messages.get": {"result": {"messages": [
                              {"id": 600, "author_id": 249, "date": "2026-11-29T09:00:00+02:00", "text": "Привіт"},  # older: another one
                              {"id": 601, "author_id": 249, "date": "2026-11-30T12:00:30+02:00", "text": "Привіт"}], "users": []}},
                          "im.message.add": {"result": 777}}, calls)
    now = datetime(2026, 11, 30, 10, 1, tzinfo=UTC)
    item = {**outbox_item(7, "Привіт", datetime(2026, 11, 30, 10, 0, tzinfo=UTC)), "attempts": 1}
    item = deliver(b24, item, now)
    assert (item["status"], item["b24_id"]) == ("synced", 601) and "im.message.add" not in calls
    # the same text only from long ago - this one is new and is sent
    item = deliver(b24, {**outbox_item(7, "Привіт", datetime(2026, 12, 2, 10, 0, tzinfo=UTC)), "attempts": 1}, now)
    assert (item["status"], item["b24_id"]) == ("synced", 777)


def test_outbox_old_task_gets_a_comment():
    from datetime import UTC, datetime

    from app.plugins.builtin.devportal.backend import deliver, outbox_item

    b24 = _outbox_client({"tasks.task.get": {"result": {"task": {"id": "8", "chatId": "0"}}},
                          "task.commentitem.add": {"result": 42}}, [])
    now = datetime(2026, 11, 30, 10, 0, tzinfo=UTC)
    item = deliver(b24, outbox_item(8, "Коментар", now), now)
    assert (item["status"], item["b24_id"], item["where"]) == ("synced", 42, "comments")


def test_chat_message_files_pictures_first_of_all():
    # 0.9.0 (1.37.0): task 23898, 30.11 - a photo of the receipt in the chat (params.FILE_ID + files of the answer)
    from app.plugins.builtin.devportal.backend import media_type

    b24 = client({"im.dialog.messages.get": {"result": {
        "messages": [{"id": 1763973, "author_id": 413, "date": "2026-11-30T02:04:30+02:00", "text": "дивне відображення",
                      "params": {"FILE_ID": [239546, 5]}},
                     {"id": 1763971, "author_id": 413, "date": "2026-11-30T00:22:13+02:00", "text": "додатково", "params": []}],
        "users": [{"id": 413, "name": "Дмитро Кравченко"}],
        "files": [{"id": 239546, "type": "image", "name": "PXL_20261129_094425709.jpg", "size": 81027,
                   "image": {"width": 813, "height": 1080}, "urlShow": "https://b24.test/bitrix/services/main/ajax.php?x"}]}}})
    rows, source, _ = task_comments(b24, 23898, 87052)
    assert source == "chat" and rows[0]["files"] == []
    assert rows[1]["files"] == [{"id": 239546, "name": "PXL_20261129_094425709.jpg", "type": "image", "size": 81027, "width": 813, "height": 1080}]
    assert media_type("a.jpg") == "image/jpeg" and media_type("без розширення") == "application/octet-stream"


def test_task_attachments_are_kept_and_downloaded_once(tmp_path):
    # 0.10.0 (B24 26088): task 26088 had one attachment - attached object 183988, an .xlsx of 12224 bytes
    from app.plugins.builtin.devportal.backend import attachment_file, stored_attachments, sync_attachments

    downloads = []

    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/batch.json"):
            body = json.loads(request.content)
            assert body["cmd"] == {"a183988": "disk.attachedObject.get?id=183988", "a5": "disk.attachedObject.get?id=5"}
            return httpx.Response(200, json={"result": {"result": {
                "a183988": {"ID": "183988", "NAME": "палиці і окуляри.xlsx", "SIZE": "4",
                            "DOWNLOAD_URL": "https://b24.test/bitrix/tools/disk/uf.php?attachedId=183988&auth=x",
                            "CREATE_TIME": "2026-11-28T14:10:32+02:00"},
                "a5": {"ID": "5", "NAME": "великий.zip", "SIZE": str(30 * 1024 * 1024), "DOWNLOAD_URL": "https://b24.test/big"}}}})
        downloads.append(str(request.url))
        return httpx.Response(200, content=b"xlsx")

    b24 = B24Client("https://b24.test/rest/1/code/", transport=httpx.MockTransport(handle))
    items = sync_attachments(b24, 26088, ["183988", 5], tmp_path)
    assert [(item["id"], item["type"], item["stored"]) for item in items] == [(183988, "file", True), (5, "file", False)]
    assert "20 МБ" in items[1]["error"]
    assert attachment_file(26088, items[0], tmp_path).read_bytes() == b"xlsx"
    assert len(downloads) == 1 and "attachedId=183988" in downloads[0]
    assert stored_attachments(26088, tmp_path) == items
    sync_attachments(b24, 26088, [183988, 5], tmp_path)
    assert len(downloads) == 1  # the same size is kept - not downloaded again
    assert sync_attachments(b24, 26088, False, tmp_path) == [] and stored_attachments(26088, tmp_path) == []


def test_attachment_names_are_safe_for_the_agent_folder():
    from app.plugins.builtin.devportal.backend import file_kind, safe_name

    assert safe_name(r'a/b\c:d*?"<>|.xlsx') == "a_b_c_d_.xlsx" and safe_name(" ..") == "file"
    assert file_kind("знімок.PNG") == "image" and file_kind("таблиця.xlsx") == "file"


def test_agent_files_point_and_paragraph():
    from app.plugins import hooks
    from app.plugins.builtin.agents.logic import files_paragraph

    text = files_paragraph([{"name": "палиці.xlsx", "size": 12224}, {"name": "фото.png", "size": 3 * 1048576}], r"D:\DEV2\Task\26088")
    assert r"D:\DEV2\Task\26088\attachments\палиці.xlsx (12 КБ)" in text and "фото.png (3.0 МБ)" in text
    assert "agent_files" in hooks.POINTS


# 0.11.0 (Aftertime 1.42.0): reply as the quote of Bitrix24, mention search, change of one's own message

def test_reply_is_the_quote_bitrix_writes():
    from app.plugins.builtin.devportal.backend import quoted

    text = quoted("так, зробимо", {"id": 1755263, "author": "Костянтин Коваленко", "date": "2026-11-28T01:51:00+02:00",
                                   "text": "-" * 54 + "\nІван [27.11.2026 10:00] #chat1/2\nстаре\n" + "-" * 54 + "\n1. Відкрийте"}, 87052)
    assert text == ("-" * 54 + "\nКостянтин Коваленко [28.11.2026 01:51] #chat87052/1755263\n1. Відкрийте\n" + "-" * 54 + "\nтак, зробимо")


def test_edited_flag_and_message_change():
    from app.plugins.builtin.devportal.backend import edit_message

    b24 = client({"im.dialog.messages.get": {"result": {
        "messages": [{"id": 12, "author_id": 5, "date": "2026-11-29T10:00:00", "text": "друге", "params": {"IS_EDITED": "Y"}}],
        "users": [{"id": 5, "name": "Іван"}]}}})
    rows, _, _ = task_comments(b24, 7, 99)
    assert rows[0]["edited"] is True and rows[0]["deleted"] is False
    sent = []
    b24 = client({"im.message.update": lambda body: sent.append(body) or {"result": True},
                  "task.commentitem.update": lambda body: sent.append(body) or {"result": True}})
    edit_message(b24, 7, 12, "нове", "chat")
    edit_message(b24, 8, 42, "інше", "comments")
    assert sent == [{"MESSAGE_ID": 12, "MESSAGE": "нове"}, {"TASKID": 8, "ITEMID": 42, "FIELDS": {"POST_MESSAGE": "інше"}}]


def test_person_hint_for_mention():
    from app.plugins.builtin.devportal.backend import person_hint

    assert person_hint({"id": 413, "name": "Дмитро Кравченко", "work_position": "IT-адміністратор", "avatar": "a.jpg"}) == {
        "id": 413, "name": "Дмитро Кравченко", "position": "IT-адміністратор", "icon": "a.jpg", "active": True}


def test_own_message_is_deleted_in_bitrix():
    from app.plugins.builtin.devportal.backend import delete_message

    sent = []
    b24 = client({"im.message.delete": lambda body: sent.append(body) or {"result": True},
                  "task.commentitem.delete": lambda body: sent.append(body) or {"result": True}})
    delete_message(b24, 7, 12, "chat")
    delete_message(b24, 8, 42, "comments")
    assert sent == [{"MESSAGE_ID": 12}, {"TASKID": 8, "ITEMID": 42}]
    b24 = client({"im.message.delete": {"result": False}})
    try:
        delete_message(b24, 7, 13, "chat")
    except Exception as error:
        assert "лише свої" in str(error)
    else:
        raise AssertionError("not deleted must fail")
