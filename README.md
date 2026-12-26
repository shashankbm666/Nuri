# NURI | Autonomous Robotic Vitals & OPD Triage System

NURI is an autonomous healthcare prototype designed to streamline pre-consultation workflows in outpatient departments (OPDs). It integrates symptom-based triage, intelligent seat allocation, robotic vital sign collection and real-time patient monitoring.

**[Visit Live Website](https://nuri001.vercel.app/)**

<img width="520" alt="NURI Autonomous Healthcare Robot" src="https://github.com/user-attachments/assets/6b28878d-dc65-415a-a3ba-777e3f0fa8ef" />

## The Problem

Traditional outpatient workflows rely heavily on manual vital sign collection, registration-based queues and separate patient records. This can increase staff workload and delay the identification of patients requiring attention.

## What NURI Addresses

| Existing Challenge | NURI's Approach |
|---|---|
| Manual vital sign collection | Autonomous robotic measurement |
| Registration-based queues | Symptom-based priority allocation |
| Unstructured waiting areas | Automated seat assignment |
| Manual data entry | Direct sensor-to-database communication |
| Fragmented patient history | Centralized digital health records |
| Limited visibility into health changes | Automated historical trend analysis |

## How It Works

1. **Registration** — Patients authenticate through Auth0 and complete their health profile.
2. **Triage** — A symptom survey determines a preliminary urgency level.
3. **Seat Allocation** — Patients receive an available seat based on priority and robot travel optimization.
4. **Robot Dispatch** — The ESP32 robot navigates to the assigned seat.
5. **Vitals Collection** — Heart rate, blood oxygen saturation and temperature are measured and uploaded.
6. **Clinical Review** — Doctors review patient information, symptoms, readings and historical trends.

## Triage Priority

| Priority | Classification |
|---|---|
| 🔴 Red | Immediate |
| 🟠 Orange | Very urgent |
| 🟡 Yellow | Urgent |
| 🟢 Green | Standard |
| 🔵 Blue | Non-urgent |

The classification uses a rule-based system inspired by the Manchester Triage System and requires clinical confirmation.

## Key Features

### Patient Dashboard
- Secure Auth0 sign-in
- Digital symptom assessment
- Automatic seat allocation
- Robot dispatch and recall
- Live vital sign monitoring
- Visit history and downloadable PDF reports
- English, Hindi, Kannada and Spanish support

### Doctor Dashboard
- Priority-based patient queue
- Live seat occupancy monitoring
- Patient health profiles and symptom summaries
- Historical vital sign comparison
- Automated trend analysis assistant
- Robot dispatch and seat management

## Hardware Architecture

| Component | Function |
|---|---|
| ESP32 DevKit V1 | Central controller and Wi-Fi communication |
| MAX30102 | Heart rate and blood oxygen measurement |
| DS18B20 | Temperature measurement |
| BFD-1000 | Five-channel line tracking |
| HC-SR04 | Obstacle detection |
| L298N | DC motor control |
| Servo Motor | Steering control |
| SSD1306 OLED | Visual feedback and animated expressions |
| MAX98357A | Audio feedback and voice assistance |

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | PostgreSQL, Supabase |
| Authentication | Auth0 |
| Frontend Hosting | Vercel |
| Backend Hosting | Render |
| Embedded System | ESP32, Arduino Framework |
| Communication | HTTPS, REST API |
| Audio Storage | LittleFS |

## Accuracy & Reliability

| Parameter | Validation Status |
|---|---|
| Heart rate | Reference-device validation pending |
| Blood oxygen (SpO₂) | Reference-device validation pending |
| Temperature | Clinical calibration pending |
| Triage classification | Clinical validation pending |
| Trend analysis | Rule-based historical comparison |
| Seat allocation | Software-tested with simulated scenarios |

Clinical accuracy percentages have yet to be established through controlled testing against validated medical instruments.

## Current Prototype Scope

- Four simultaneous patient seats
- Five-level triage classification
- Three physiological measurements
- Four supported languages
- Autonomous line-following navigation
- Cloud-based patient records

## Future Scope

- Clinical sensor calibration and validation
- Multi-robot coordination
- Dynamic obstacle avoidance and mapping
- Hospital information system integration
- Expanded physiological monitoring

## Disclaimer

NURI is a research and demonstration prototype. Its measurements, triage classifications and automated insights are intended for evaluation purposes only. Clinical decisions require qualified healthcare professionals and medically validated equipment.
