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
