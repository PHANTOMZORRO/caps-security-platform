import re

with open('d:\\C.A.P.S\\backend\\main.py', 'r', encoding='utf-8') as f:
    content = f.read()

lifespan_patch = """
    import database
    database.init_db()
    users, nodes, auths, test_auths, incs, alerts = database.load_all()
    users_db.update(users)
    cctv_nodes.update({k: CCTVNode(**v) for k, v in nodes.items()})
    authorities.update({k: Authority(**v) for k, v in auths.items()})
    test_authorities.update({k: Authority(**v) for k, v in test_auths.items()})
    incidents.extend([Incident(**v) for v in incs])
    active_alerts.update({k: Alert(**v) for k, v in alerts.items()})

    # Pre-load YOLO model
"""
content = content.replace('    # Pre-load YOLO model\n', lifespan_patch)

replacements = [
    (
        '''users_db[req.email] = {
        "password_hash": hashed,
        "role": "CCTV_ADMIN",
        "ref_id": node_id
    }''',
        '''user_data = {
        "password_hash": hashed,
        "role": "CCTV_ADMIN",
        "ref_id": node_id
    }
    users_db[req.email] = user_data
    import database; database.save_user(req.email, user_data)'''
    ),
    (
        '''cctv_nodes[node_id] = node''',
        '''cctv_nodes[node_id] = node
    import database; database.save_node(node_id, node.model_dump())'''
    ),
    (
        '''users_db[req.email] = {
        "password_hash": hashed,
        "role": "AUTHORITY",
        "ref_id": auth_id
    }''',
        '''user_data = {
        "password_hash": hashed,
        "role": "AUTHORITY",
        "ref_id": auth_id
    }
    users_db[req.email] = user_data
    import database; database.save_user(req.email, user_data)'''
    ),
    (
        '''authorities[auth_id] = auth''',
        '''authorities[auth_id] = auth
    import database; database.save_authority(auth_id, auth.model_dump(), is_test=False)'''
    ),
    (
        '''test_authorities[auth_id] = auth''',
        '''test_authorities[auth_id] = auth
    import database; database.save_authority(auth_id, auth.model_dump(), is_test=True)'''
    ),
    (
        '''incidents.append(incident)''',
        '''incidents.append(incident)
    import database; database.save_incident(incident.id, incident.model_dump())'''
    ),
    (
        '''active_alerts[alert_id] = alert''',
        '''active_alerts[alert_id] = alert
        import database; database.save_alert(alert_id, alert.model_dump())'''
    ),
    (
        '''alert.status = "ACCEPTED"''',
        '''alert.status = "ACCEPTED"
    import database; database.save_alert(alert_id, alert.model_dump())'''
    ),
    (
        '''incident.status = "ACCEPTED"''',
        '''incident.status = "ACCEPTED"
    database.save_incident(incident.id, incident.model_dump())'''
    ),
    (
        '''alert.status = "DECLINED"''',
        '''alert.status = "DECLINED"
    import database; database.save_alert(alert_id, alert.model_dump())'''
    ),
    (
        '''alert.status = "TIMEOUT"''',
        '''alert.status = "TIMEOUT"
        import database; database.save_alert(alert_id, alert.model_dump())'''
    ),
    (
        '''incident.status = "RESOLVED"''',
        '''incident.status = "RESOLVED"
    import database; database.save_incident(incident.id, incident.model_dump())'''
    ),
    (
        '''cctv_nodes[node_id].status = "SECURE"''',
        '''cctv_nodes[node_id].status = "SECURE"
    database.save_node(node_id, cctv_nodes[node_id].model_dump())'''
    )
]

for old, new in replacements:
    content = content.replace(old, new)

with open('d:\\C.A.P.S\\backend\\main.py', 'w', encoding='utf-8') as f:
    f.write(content)

print('Success')
