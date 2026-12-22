"""MQTT feed: host:port is accepted and the topic is subscribed on every (re)connect."""
import sys
import types

from app.facility import mqtt_subscriber as sub


class _Client:
    last = None

    def __init__(self, *_a):
        self.subscribed, self.target = [], None
        _Client.last = self

    def reconnect_delay_set(self, **_k):
        pass

    def connect_async(self, host, port, keepalive=60):
        self.target = (host, port)

    def loop_start(self):
        pass

    def loop_stop(self):
        pass

    def disconnect(self):
        pass

    def subscribe(self, topic):
        self.subscribed.append(topic)


def test_host_port_and_resubscribe(monkeypatch):
    fake = types.ModuleType("paho.mqtt.client")
    fake.Client = _Client
    fake.CallbackAPIVersion = types.SimpleNamespace(VERSION2=2)
    for name in ("paho", "paho.mqtt"):
        monkeypatch.setitem(sys.modules, name, types.ModuleType(name))
    sys.modules["paho.mqtt"].client = fake
    monkeypatch.setitem(sys.modules, "paho.mqtt.client", fake)
    monkeypatch.setenv("FACILITY_MQTT_BROKER", "broker.lab:2883")
    monkeypatch.setenv("FACILITY_MQTT_TOPIC", "lab/env")
    sub.start_mqtt_subscriber()
    client = _Client.last
    assert client.target == ("broker.lab", 2883)
    client.on_connect(client, None, None, 0)
    client.on_disconnect(client, None, 1)
    assert sub.mqtt_runtime_status()["status"] == "ERROR"
    client.on_connect(client, None, None, 0)
    assert client.subscribed == ["lab/env", "lab/env"]
    sub.stop_mqtt_subscriber()
