#pragma once
#include <Arduino.h>
#include <WiFiUdp.h>

// Listens for UDP broadcast discovery probes from the TV service.
// Protocol: TV broadcasts protocol::DISCOVERY_MAGIC ("AMBILIGHT_DISCOVER") on
// protocol::PORT_DISCOVERY. We reply with "AMBILIGHT_DISCOVER:<our_ip>" so the TV sends
// ambilight frames directly to this ESP32 on protocol::PORT_FRAME.
class DiscoveryResponder {
public:
    static DiscoveryResponder& instance();

    void begin();
    void handle();   // call every loop iteration

    // ms since the last discovery probe from a TV (GET /metrics last_discovery_ms), -1 if none
    // yet. Says that a TV looked for us, not that it is sending frames.
    int64_t lastProbeAgeMs() const { return _anyProbe ? (int64_t)(millis() - _lastProbeMs) : -1; }

private:
    DiscoveryResponder() = default;

    WiFiUDP  _udp;
    bool     _started = false;
    bool     _anyProbe = false;
    uint32_t _lastProbeMs = 0;
};
