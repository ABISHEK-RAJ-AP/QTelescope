# Facility telemetry over MQTT

```
pip install -r backend/requirements.txt
FACILITY_MQTT_BROKER=broker-host:1883
FACILITY_MQTT_TOPIC=qtelescope/facility/env      # default
FACILITY_MQTT_USERNAME=<optional>
FACILITY_MQTT_PASSWORD=<optional>
```

Message (one object, a list, or `{"records": [...]}`):

```json
{"backend_id": "<backend id>", "channel": "cryo_temp_mK", "value": 12.5, "unit": "mK"}
```

The Environment page shows `MQTT: connected / not connected / not set up`. The subscriber reconnects
on its own. TLS to the broker is not supported yet.
