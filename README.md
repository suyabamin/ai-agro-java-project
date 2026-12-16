# 🌱 AgroAI — Smart Agriculture Management & AI-Powered Field Monitoring Platform

<p align="center">
  <strong>An intelligent, multi-farm agricultural management platform powered by AI, real-time field monitoring, and data-driven decision support.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Java-21-orange?logo=openjdk" alt="Java 21" />
  <img src="https://img.shields.io/badge/Spring%20Boot-3.3.6-brightgreen?logo=springboot" alt="Spring Boot" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-blue?logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Python-3.12-yellow?logo=python" alt="Python" />
  <img src="https://img.shields.io/badge/FastAPI-AI%20Service-009688?logo=fastapi" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Firebase-Authentication%20%26%20Firestore-FFCA28?logo=firebase" alt="Firebase" />
</p>

---

## 📌 Table of Contents

1. [Project Overview](#-project-overview)
2. [Problem Statement](#-problem-statement)
3. [Project Objectives](#-project-objectives)
4. [System Scope](#-system-scope)
5. [User Roles](#-user-roles)
6. [Core Features](#-core-features)
7. [Software Requirements Specification (SRS)](#-software-requirements-specification-srs)
8. [System Architecture](#-system-architecture)
9. [System Diagrams](#-system-diagrams)
10. [Technology Stack](#-technology-stack)
11. [AI & Machine Learning](#-ai--machine-learning)
12. [Database Design](#-database-design)
13. [API Architecture](#-api-architecture)
14. [Security & Authorization](#-security--authorization)
15. [Project Structure](#-project-structure)
16. [Installation & Setup](#-installation--setup)
17. [Environment Configuration](#-environment-configuration)
18. [Testing & Quality Assurance](#-testing--quality-assurance)
19. [Deployment Architecture](#-deployment-architecture)
20. [Current Implementation Status](#-current-implementation-status)
21. [Future Enhancements](#-future-enhancements)
22. [Contributing](#-contributing)
23. [License](#-license)

---

# 🌱 Project Overview

**AgroAI** is a smart agriculture management platform designed to connect farm owners, farmers, and AI-powered agricultural monitoring services in a unified digital ecosystem.

The platform enables users to register and manage multiple farms, organize agricultural fields, recruit farmers, manage assignments, submit agricultural measurements, analyze crop conditions, monitor field status, and maintain agricultural activity records.

AgroAI integrates machine learning with traditional farm management workflows to support data-driven agricultural decisions.

Unlike a simple crop prediction application, AgroAI provides a complete agricultural management environment where farm operations, workforce management, field telemetry, AI analysis, irrigation planning, and financial records work together.

### Project Information

| Attribute | Description |
|---|---|
| Project Name | AgroAI |
| Project Type | AI-Powered Agricultural Management System |
| Architecture | Modular Full-Stack Architecture |
| Frontend | React + TypeScript |
| Backend | Java Spring Boot |
| AI Service | Python FastAPI |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| Primary Currency | BDT |
| Target Users | Farm Owners and Farmers |

---

# ❗ Problem Statement

Traditional agricultural management often relies on manual record-keeping, disconnected communication, and experience-based decision-making.

This creates several challenges:

- Farmers may not have access to structured agricultural data analysis.
- Farm owners struggle to manage multiple farms, fields, and workers.
- Agricultural measurements are often recorded inconsistently.
- Crop health problems may not be identified early.
- Irrigation decisions may lack sufficient field information.
- Farmer recruitment and assignment records are difficult to maintain.
- Historical agricultural activities are not always available in one place.
- Financial records and workforce activities may be disconnected.

AgroAI aims to address these problems through an integrated agricultural management and AI-assisted monitoring platform.

---

# 🎯 Project Objectives

1. Provide centralized management of multiple farms and agricultural fields.
2. Enable farm owners to recruit and manage farmers.
3. Support field-specific farmer assignments.
4. Collect structured agricultural and soil measurements.
5. Apply machine learning to agricultural data.
6. Support crop disease detection through image-based AI.
7. Provide field status and water requirement predictions.
8. Maintain historical records of agricultural activities.
9. Support manual payment records and assignment-based reviews.
10. Provide secure, role-aware access to agricultural information.

---

# 🧩 System Scope

AgroAI consists of the following major functional modules:

| Module | Main Responsibilities |
|---|---|
| Authentication | Registration, login, account security |
| Farm Management | Farm registration, ownership, editing |
| Field Management | Field creation, field details, monitoring |
| Farmer Management | Farmer directory, profiles, recruitment |
| Job Management | Vacancy creation, applications, review |
| Assignment Management | Farmer-to-field assignment and history |
| Agricultural Monitoring | Soil and environmental measurements |
| AI Analysis | Tabular prediction and image analysis |
| Irrigation Planning | Irrigation plan management |
| Payment Management | Manual payment records and audit history |
| Review Management | Assignment-based farmer reviews |
| Activity & History | Historical operational records |
| Profile & Settings | Personal and farm preferences |

---

# 👥 User Roles

AgroAI uses contextual authorization rather than assuming that a user has only one permanent operational role.

## 1. General User

A registered user can:

- Create and manage their own farms.
- Become a farm owner after registering a farm.
- Apply for available farmer opportunities.
- Access features permitted by their current role and relationships.

## 2. Farm Owner

A farm owner can:

- Manage their farms and fields.
- Create and manage job vacancies.
- Review farmer applications.
- Create and manage farmer assignments.
- Monitor field data and AI analysis.
- Record manual payments.
- Manage assignment-based reviews.
- Access farm operational history.

## 3. Farmer

A farmer can:

- View currently assigned fields.
- Access authorized field dashboards.
- Submit agricultural measurements.
- Upload crop or leaf images for analysis.
- View available AI analysis results.
- Access authorized assignment and payment information.
- View relevant reviews and historical records.

**Important:** A user may own one farm and work as a farmer on another farm. Access permissions depend on the relevant farm, assignment, and relationship.

---

# ✨ Core Features

## 1. Authentication & User Management

- User registration and login.
- Firebase Authentication integration.
- Account profile management.
- Protected application routes.
- Authenticated backend requests.

## 2. Multi-Farm Management

- Register multiple farms.
- Manage farm information.
- Farm-specific dashboards.
- Create and manage multiple fields.
- Farm and field ownership relationships.

## 3. Farmer Recruitment

- Publish agricultural job vacancies.
- Browse available opportunities.
- Submit job applications.
- Review and manage applications.
- Maintain recruitment records.

## 4. Farmer Assignment Management

- Assign farmers to specific fields.
- Support multiple farmer-to-field relationships.
- Track assignment history.
- Maintain historical assignment tenure.
- Restrict farmers to currently assigned fields.

An approved job application does not automatically create a field assignment. Assignment is an explicit owner-controlled operation.

## 5. Agricultural Field Monitoring

Farmers can submit the following measurements:

| Measurement | Unit |
|---|---|
| Nitrogen (N) | mg/kg |
| Phosphorus (P) | mg/kg |
| Potassium (K) | mg/kg |
| Temperature | °C |
| Relative Humidity | % |
| Soil pH | 0–14 |
| Rainfall | mm |
| Soil Moisture | % |

Submitted data is associated with the relevant field and can be used for AI-based agricultural analysis.

## 6. AI-Powered Agricultural Analysis

- Water requirement prediction.
- Agricultural field status prediction.
- Crop recommendation/classification.
- Leaf image disease analysis through a separate image-analysis workflow.
- Analysis history.
- Model provenance and processing status.

## 7. Irrigation Planning

- Irrigation plan creation.
- Plan details and management.
- Irrigation history.

Irrigation recommendations must be based on available data and supported logic. The system must not present unavailable estimates as real predictions.

## 8. Payment Management

- Farm-level payment records.
- Assignment-level payment records.
- Multiple payment entries.
- BDT currency.
- Payment correction through audit-preserving reversal records.

Payments are manually recorded. A recorded payment does not mean that an actual bank or mobile financial transaction has been verified.

## 9. Review Management

- Assignment-based reviews.
- Rating scale: 1–5.
- Optional comments.
- 24-hour editing window.
- Historical review revisions.

## 10. Activity & History

- Agricultural activity records.
- Field measurement history.
- AI analysis history.
- Assignment history.
- Payment history.
- Review history.

---

# 📋 Software Requirements Specification (SRS)

This section provides a concise SRS overview. It is not a substitute for a separately maintained, formally approved SRS document.

## 1. Functional Requirements

| ID | Requirement |
|---|---|
| FR-01 | The system shall allow users to register and authenticate. |
| FR-02 | The system shall allow a user to register multiple farms. |
| FR-03 | The system shall allow farm owners to create and manage fields. |
| FR-04 | The system shall support farmer recruitment and job applications. |
| FR-05 | The system shall allow farm owners to assign farmers to fields. |
| FR-06 | The system shall maintain assignment history. |
| FR-07 | The system shall restrict farmers to their currently assigned fields. |
| FR-08 | The system shall accept agricultural telemetry submissions. |
| FR-09 | The system shall validate telemetry values. |
| FR-10 | The system shall process agricultural data through the AI service. |
| FR-11 | The system shall maintain AI analysis results and history. |
| FR-12 | The system shall support crop image submission for disease analysis. |
| FR-13 | The system shall support irrigation plan management. |
| FR-14 | The system shall maintain manual payment records. |
| FR-15 | The system shall preserve payment correction history. |
| FR-16 | The system shall support assignment-based farmer reviews. |
| FR-17 | The system shall maintain operational activity records. |
| FR-18 | The system shall provide role-aware dashboards. |

## 2. Non-Functional Requirements

| ID | Requirement | Description |
|---|---|---|
| NFR-01 | Security | Authentication and authorization must be enforced. |
| NFR-02 | Privacy | Users must not access unauthorized farm or field data. |
| NFR-03 | Reliability | Failed AI processing must be handled safely. |
| NFR-04 | Maintainability | Frontend, backend, and AI service remain modular. |
| NFR-05 | Scalability | The architecture should support multiple farms and users. |
| NFR-06 | Usability | Interfaces should be responsive and user-friendly. |
| NFR-07 | Data Integrity | Historical and financial records must be preserved. |
| NFR-08 | Interoperability | Services communicate through defined APIs. |
| NFR-09 | Performance | API and AI processing should use appropriate timeouts and error handling. |
| NFR-10 | Auditability | Important operational changes should be traceable. |

## 3. External Interface Requirements

**User Interface**
- Responsive web interface.
- Role-aware navigation.
- Farm and field dashboards.
- Forms, tables, charts, and analysis result views.

**Software Interfaces**
- Firebase Authentication.
- Cloud Firestore.
- Spring Boot REST APIs.
- FastAPI inference APIs.

**Communication Interfaces**
- HTTPS in deployed environments.
- JSON-based REST communication.
- Authenticated requests between frontend and backend.
- Protected backend-to-AI service communication.

## 4. Business Rules

- A farm creator becomes the farm owner.
- A user can have different contextual roles across farms.
- Only authorized owners can manage their farm's operational resources.
- Farmers can access only their currently assigned fields.
- Job approval does not automatically create an assignment.
- Assignment history must be retained.
- Manual payment records must not imply verified financial transfers.
- Payment corrections must preserve audit history.
- Reviews are linked to the exact assignment tenure.
- AI results must not be fabricated when a model is unavailable.

---

# 🏗️ System Architecture

AgroAI follows a modular, service-oriented architecture with three primary application layers.

1. **Frontend Layer:** React-based user interface.
2. **Backend Layer:** Spring Boot application for business logic and API management.
3. **AI Layer:** Python FastAPI service for machine learning inference.

Firebase provides authentication and cloud data storage.

## High-Level Architecture Diagram

```mermaid
flowchart TB
    U["Users<br/>Farm Owner / Farmer"]
    FE["React 19 + TypeScript<br/>Frontend"]
    AUTH["Firebase Authentication"]
    BE["Spring Boot 3.3.6<br/>REST API"]
    DB[("Cloud Firestore")]
    AI["Python FastAPI<br/>AI Inference Service"]
    ML["ML Models<br/>Water Need / Field Status / Crop"]
    IMG["Image Disease Analysis<br/>Separate Model Workflow"]
    STORAGE["Image Storage Provider<br/>Configuration Required"]

    U --> FE
    FE --> AUTH
    FE -->|"Authenticated API Requests"| BE
    BE --> DB
    BE -->|"Protected Inference Request"| AI
    AI --> ML
    AI --> IMG
    FE -->|"Image Submission"| BE
    BE --> STORAGE
    BE -->|"Persist Results"| DB
```

---

# 📊 System Diagrams

The following diagrams describe the intended system design and major workflows. They are architectural documentation, not proof that every workflow has passed live integration testing.

## 1. Use Case Diagram

```mermaid
flowchart LR
    Owner["Farm Owner"]
    Farmer["Farmer"]
    User["Registered User"]

    subgraph AgroAI["AgroAI Platform"]
        A["Register / Login"]
        B["Manage Farms"]
        C["Manage Fields"]
        D["Publish Jobs"]
        E["Apply for Jobs"]
        F["Manage Applications"]
        G["Assign Farmers"]
        H["Submit Field Data"]
        I["Upload Leaf Image"]
        J["View AI Analysis"]
        K["Manage Irrigation"]
        L["Record Payments"]
        M["Manage Reviews"]
        N["View History"]
    end

    User --> A
    User --> B
    Owner --> C
    Owner --> D
    Farmer --> E
    Owner --> F
    Owner --> G
    Farmer --> H
    Farmer --> I
    Farmer --> J
    Owner --> J
    Owner --> K
    Owner --> L
    Farmer --> L
    Owner --> M
    Farmer --> M
    Owner --> N
    Farmer --> N
```

## 2. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    USER ||--o{ FARM : owns
    FARM ||--o{ FIELD : contains
    FARM ||--o{ JOB : publishes
    USER ||--o{ JOB_APPLICATION : submits
    JOB ||--o{ JOB_APPLICATION : receives
    USER ||--o{ ASSIGNMENT : farmer
    FIELD ||--o{ ASSIGNMENT : assigned_to
    ASSIGNMENT ||--o{ SOIL_TELEMETRY : generates
    FIELD ||--o{ AI_ANALYSIS : analyzed
    ASSIGNMENT ||--o{ PAYMENT : related_to
    FARM ||--o{ PAYMENT : records
    ASSIGNMENT ||--o{ REVIEW : receives
    USER ||--o{ REVIEW : participates_in
    FIELD ||--o{ IRRIGATION_PLAN : has
    FIELD ||--o{ ACTIVITY_LOG : records

    USER {
        string userId PK
        string email
        string displayName
    }

    FARM {
        string farmId PK
        string ownerId FK
        string farmName
        string location
    }

    FIELD {
        string fieldId PK
        string farmId FK
        string fieldName
        string cropType
    }

    JOB {
        string jobId PK
        string farmId FK
        string title
        string status
    }

    JOB_APPLICATION {
        string applicationId PK
        string jobId FK
        string applicantId FK
        string status
    }

    ASSIGNMENT {
        string assignmentId PK
        string fieldId FK
        string farmerId FK
        string status
        date startDate
        date endDate
    }

    SOIL_TELEMETRY {
        string telemetryId PK
        string fieldId FK
        float nitrogen
        float phosphorus
        float potassium
        float temperature
        float humidity
        float ph
        float rainfall
        float soilMoisture
    }

    AI_ANALYSIS {
        string analysisId PK
        string fieldId FK
        string status
        string predictedResult
        string modelVersion
    }

    PAYMENT {
        string paymentId PK
        string farmId FK
        string assignmentId FK
        float amount
        string currency
        string status
    }

    REVIEW {
        string reviewId PK
        string assignmentId FK
        int rating
        string comment
    }

    IRRIGATION_PLAN {
        string planId PK
        string fieldId FK
        string status
    }

    ACTIVITY_LOG {
        string activityId PK
        string fieldId FK
        string activityType
        date createdAt
    }
```

> Note: This is a conceptual ER diagram. The actual Firestore structure may use document references, subcollections, denormalized fields, and separate audit records. It should not be interpreted as a claim that every entity is stored as a relational table.

## 3. Class Diagram

```mermaid
classDiagram
    class User {
        +String userId
        +String email
        +String displayName
        +register()
        +authenticate()
    }

    class Farm {
        +String farmId
        +String ownerId
        +String name
        +createField()
        +updateFarm()
    }

    class Field {
        +String fieldId
        +String farmId
        +String name
        +getFieldStatus()
    }

    class Assignment {
        +String assignmentId
        +String farmerId
        +String fieldId
        +Date startDate
        +Date endDate
        +activate()
        +terminate()
    }

    class SoilTelemetry {
        +String telemetryId
        +float nitrogen
        +float phosphorus
        +float potassium
        +float temperature
        +float humidity
        +float ph
        +float rainfall
        +float soilMoisture
        +validate()
    }

    class AIAnalysis {
        +String analysisId
        +String status
        +String modelVersion
        +process()
        +getResult()
    }

    class Payment {
        +String paymentId
        +float amount
        +String currency
        +String status
        +record()
        +reverse()
    }

    class Review {
        +String reviewId
        +int rating
        +String comment
        +create()
        +edit()
    }

    User "1" --> "0..*" Farm : owns
    Farm "1" --> "1..*" Field : contains
    User "1" --> "0..*" Assignment : farmer
    Field "1" --> "0..*" Assignment : assignment history
    Field "1" --> "0..*" SoilTelemetry : receives
    Field "1" --> "0..*" AIAnalysis : analyzed
    Assignment "1" --> "0..*" Payment : payment records
    Assignment "1" --> "0..1" Review : review
```

## 4. Sequence Diagram — Farmer Telemetry Submission

```mermaid
sequenceDiagram
    actor Farmer
    participant UI as React Frontend
    participant Auth as Firebase Auth
    participant API as Spring Boot API
    participant DB as Firestore
    participant AI as FastAPI AI Service

    Farmer->>UI: Enter 8 agricultural measurements
    UI->>Auth: Get authenticated identity/token
    Auth-->>UI: Authentication token
    UI->>API: Submit telemetry + token
    API->>API: Authenticate and authorize farmer
    API->>API: Verify current field assignment
    API->>API: Validate measurement ranges
    API->>DB: Store telemetry
    DB-->>API: Telemetry stored
    API-->>UI: Submission accepted

    API->>DB: Create analysis record (PENDING)
    API->>DB: Update analysis status (PROCESSING)
    API->>AI: Send validated field features
    AI->>AI: Load trained model artifacts
    AI-->>API: Prediction + model provenance
    API->>DB: Persist analysis results
    API->>DB: Mark analysis COMPLETED
    UI->>API: Fetch analysis status/result
    API-->>UI: Analysis result and field status
    UI-->>Farmer: Display available results
```

If authorization fails, the API must reject the request. If the model is unavailable, the system must report a controlled failure instead of inventing predictions.

## 5. Activity Diagram — Agricultural Analysis

```mermaid
flowchart TD
    A([Start]) --> B[Farmer opens assigned field]
    B --> C[Enter agricultural measurements]
    C --> D[Submit telemetry]
    D --> E{Authenticated?}
    E -- No --> X[Reject request]
    E -- Yes --> F{Currently assigned?}
    F -- No --> X
    F -- Yes --> G{Measurements valid?}
    G -- No --> Y[Show validation errors]
    G -- Yes --> H[Save telemetry]
    H --> I[Create PENDING analysis]
    I --> J[Set PROCESSING]
    J --> K{AI model available?}
    K -- No --> L[Set FAILED / MODEL_UNAVAILABLE]
    K -- Yes --> M[Run inference]
    M --> N{Inference successful?}
    N -- No --> L
    N -- Yes --> O[Persist predictions]
    O --> P[Set COMPLETED]
    P --> Q[Display field status]
    L --> R[Display safe failure message]
    Q --> S([End])
    R --> S
    X --> S
    Y --> S
```

## 6. Data Flow Diagram (DFD) — Level 0

```mermaid
flowchart LR
    Owner["Farm Owner"]
    Farmer["Farmer"]
    System(("AgroAI System"))
    DB[("Agricultural Data Store")]
    AI(("AI Inference Service"))

    Owner -->|"Farm, field, job, assignment data"| System
    System -->|"Farm and workforce information"| Owner

    Farmer -->|"Telemetry and crop images"| System
    System -->|"Field status and analysis results"| Farmer

    System -->|"Validated agricultural features"| AI
    AI -->|"Predictions and processing status"| System

    System <-->|"Persist and retrieve records"| DB
```

## 7. Component Diagram

```mermaid
flowchart TB
    subgraph Frontend["Frontend Application"]
        AUTH_UI["Authentication UI"]
        OWNER_UI["Owner Dashboard"]
        FARMER_UI["Farmer Dashboard"]
        FIELD_UI["Field Monitoring UI"]
        AI_UI["AI Result UI"]
    end

    subgraph Backend["Spring Boot Backend"]
        AUTH_API["Authentication / Identity"]
        FARM_API["Farm & Field Module"]
        WORK_API["Job & Assignment Module"]
        MON_API["Telemetry & Monitoring Module"]
        AI_API["AI Integration Module"]
        FIN_API["Payment & Review Module"]
    end

    subgraph External["External Services"]
        FIREBASE["Firebase Auth"]
        FIRESTORE["Firestore"]
        FASTAPI["FastAPI"]
        MODELS["ML Model Artifacts"]
        IMGSTORE["Image Storage Provider"]
    end

    AUTH_UI --> AUTH_API
    OWNER_UI --> FARM_API
    OWNER_UI --> WORK_API
    FARMER_UI --> WORK_API
    FIELD_UI --> MON_API
    AI_UI --> AI_API

    AUTH_API --> FIREBASE
    FARM_API --> FIRESTORE
    WORK_API --> FIRESTORE
    MON_API --> FIRESTORE
    AI_API --> FASTAPI
    FIN_API --> FIRESTORE
    FASTAPI --> MODELS
    MON_API --> IMGSTORE
```

## 8. Deployment Diagram

```mermaid
flowchart TB
    BROWSER["User Browser"]

    subgraph WebHost["Frontend Hosting"]
        VERCEL["Vercel<br/>React + Vite Build"]
    end

    subgraph AppHost["Backend Hosting"]
        JAVA["Java Runtime<br/>Spring Boot REST API"]
        PYTHON["Python Runtime<br/>FastAPI AI Service"]
    end

    subgraph Cloud["Managed Cloud Services"]
        FIREBASE["Firebase Authentication"]
        FIRESTORE[("Cloud Firestore")]
        STORAGE["Configured Image Storage"]
    end

    BROWSER --> VERCEL
    BROWSER -->|"HTTPS API Requests"| JAVA
    VERCEL --> FIREBASE
    JAVA --> FIREBASE
    JAVA --> FIRESTORE
    JAVA --> PYTHON
    JAVA --> STORAGE
```

**Deployment note:** Vercel is suitable for the React frontend. The Spring Boot and FastAPI services require compatible backend hosting. They should not be assumed to run as ordinary Vercel static frontend deployments. Hosting providers, service URLs, secrets, and production credentials must be configured before deployment verification.

---

# 💻 Technology Stack

## Frontend

| Technology | Purpose |
|---|---|
| React 19 | Component-based user interface |
| TypeScript | Type-safe frontend development |
| Vite | Development server and production bundler |
| Tailwind CSS | Utility-first styling |
| React Router | Client-side routing |
| Axios | HTTP communication |
| Firebase SDK | User authentication |
| Charting Library | Agricultural analytics visualization |

## Backend

| Technology | Purpose |
|---|---|
| Java 21 | Backend programming language |
| Spring Boot 3.3.6 | Backend application framework |
| Spring Web | REST API development |
| Spring Security | Security and authorization |
| Maven Wrapper | Dependency and build management |
| Firebase Admin SDK | Backend Firebase integration |
| Cloud Firestore SDK | Cloud data access |
| JUnit / Mockito | Backend testing |

## AI & Machine Learning

| Technology | Purpose |
|---|---|
| Python 3.12 | AI service implementation |
| FastAPI | AI inference REST API |
| Scikit-learn | Tabular machine learning |
| Pandas | Dataset processing |
| NumPy | Numerical computation |
| Joblib | Model artifact serialization |
| OpenCV | Image processing support |
| TensorFlow / Keras | Image-model integration architecture |

## Cloud & Infrastructure

| Technology | Purpose |
|---|---|
| Firebase Authentication | Identity management |
| Cloud Firestore | NoSQL cloud database |
| Image Storage Provider | Agricultural image storage |
| Vercel | Frontend hosting target |
| Git & GitHub | Version control |
| Firebase Emulator Suite | Local Firebase integration testing |

> The actual production image storage provider and hosting configuration must be verified from the deployment environment. Listing a technology here does not imply that its production credentials or service are already configured.

---

# 🤖 AI & Machine Learning

AgroAI separates tabular agricultural prediction from image-based disease analysis.

## 1. Tabular Agricultural Prediction

The current tabular dataset contains 2,200 labeled records and 22 crop categories.

### Input Features

The model uses eight agricultural measurements:

```text
N
P
K
Temperature
Humidity
pH
Rainfall
Soil Moisture
```

### Prediction Outputs

| Model | Prediction |
|---|---|
| Water Need Model | High / Low / Moderate / Urgent |
| Field Status Model | Healthy / Attention / Critical |
| Crop Recommendation Model | One of 22 crop categories |

### Reported Model Evaluation

The following figures were reported by the model-training workflow. They should be revalidated against the saved artifacts and evaluation reports before being treated as independently verified performance claims.

| Model | Algorithm | Reported Test Accuracy | Reported Macro F1 |
|---|---|---:|---:|
| Water Need | HistGradientBoostingClassifier | 96.82% | 80.30% |
| Field Status | HistGradientBoostingClassifier | 93.86% | 90.87% |
| Crop Recommendation | RandomForestClassifier | 99.32% | 99.32% |

**Dataset limitation:** Water Need and Field Status labels were derived using `agronomic_rule_v1`. Therefore, model performance measures agreement with those dataset labels, not independently established agronomic ground truth. The Water Need model also has weaker performance on minority classes, so predictions should be interpreted carefully.

### Model Artifacts

```text
ai-service/
└── models/
    ├── water_need_model.joblib
    ├── field_status_model.joblib
    ├── crop_recommendation_model.joblib
    └── tabular_model_meta.json
```

### AI Inference Lifecycle

```text
PENDING
   |
   v
PROCESSING
   |
   +------> COMPLETED
   |
   +------> FAILED
```

The system must fail safely if a model artifact is missing, corrupted, or unavailable.

## 2. Image-Based Disease Detection

Leaf disease detection is a separate image-analysis workflow.

It requires a compatible image model and must not be confused with the tabular agricultural prediction models.

The tabular dataset does not train or validate leaf image disease classification.

When a compatible image model is unavailable, the service must return a controlled unavailable or failure status without fabricating a disease label or confidence score.

---

# 🗄️ Database Design

AgroAI uses Cloud Firestore, a document-oriented NoSQL database.

The logical data domains include:

```text
Users
Farms
Fields
Jobs
Job Applications
Assignments
Soil Telemetry
AI Analyses
Disease Analyses
Irrigation Plans
Payments
Payment Audit Records
Reviews
Review Revisions
Activity Logs
```

The actual collection names and nesting structure should be taken from the backend's Firestore repositories and security rules.

### Data Integrity Principles

- Keep farm ownership relationships consistent.
- Validate field and farm relationships.
- Preserve assignment tenure history.
- Associate telemetry and analysis records with the correct field.
- Keep payment corrections auditable.
- Link reviews to the relevant assignment.
- Enforce authorization on the backend, not only in the frontend.

---

# 🔌 API Architecture

The backend exposes REST APIs for the frontend and communicates with the AI service through protected internal requests.

### Main API Domains

| API Domain | Responsibility |
|---|---|
| Authentication / User | User identity and profile |
| Farms | Farm registration and management |
| Fields | Field management |
| Jobs | Vacancy and recruitment |
| Applications | Job applications |
| Assignments | Farmer-to-field relationships |
| Monitoring | Agricultural telemetry |
| AI Inference | Agricultural predictions |
| Disease Analysis | Image-based analysis |
| Irrigation | Irrigation planning |
| Payments | Manual payment records |
| Reviews | Assignment-based reviews |
| Activities | Operational history |

### AI Service Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/inference/tabular` | Submit tabular agricultural features |
| GET | `/api/v1/inference/tabular/availability` | Check tabular model availability |

The endpoint list above is limited to the documented AI service interfaces. Consult the backend controllers and API documentation for the complete API reference.

---

# 🔐 Security & Authorization

Security is enforced across the frontend, backend, and data-access layers.

### Authentication

- Firebase Authentication provides user authentication.
- Authenticated requests carry the relevant identity token.
- Backend services verify authenticated identities.

### Authorization

- Farm owners manage resources within their authorized farms.
- Farmers access fields associated with their active assignments.
- Historical or terminated assignments do not grant current field access.
- Resource identifiers must be validated against ownership and assignment relationships.

### AI Service Security

- Backend-to-AI requests use a protected service credential.
- The AI service should not be publicly exposed without appropriate protection.
- Model availability failures must not generate fake results.

### Financial Record Security

- Payment records are manually created.
- Payment correction must preserve audit history.
- No external financial transaction is claimed as verified by a manual record.

---

# 📁 Project Structure

The repository follows a multi-service organization. The following is a conceptual overview; consult the actual repository for the exact current directory and package names.

```text
agro-ai-java-project/
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── hooks/
│   │   ├── contexts/
│   │   ├── routes/
│   │   └── types/
│   ├── public/
│   ├── package.json
│   └── vite.config.ts
│
├── backend/
│   ├── src/
│   │   ├── main/
│   │   │   ├── java/
│   │   │   └── resources/
│   │   └── test/
│   ├── pom.xml
│   └── mvnw
│
├── ai-service/
│   ├── app/
│   ├── models/
│   ├── tests/
│   └── requirements.txt
│
├── docs/
│   ├── reports/
│   ├── architecture/
│   └── requirements/
│
├── .gitignore
├── README.md
└── .env.example
```

---

# ⚙️ Installation & Setup

## Prerequisites

Install the following tools:

- Git
- Node.js and npm
- Java 21 JDK
- Python 3.12
- Firebase project or Firebase Emulator Suite

## 1. Clone the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
cd agro-ai-java-project
```

## 2. Frontend Setup

```bash
cd frontend
npm install
```

Configure the frontend environment variables using the provided example file.

Run the development server:

```bash
npm run dev
```

The Vite development server normally starts at:

```text
http://localhost:5173
```

## 3. Backend Setup

Open another terminal:

```bash
cd backend
```

Build the application:

```bash
./mvnw clean package
```

On Windows:

```powershell
.\mvnw.cmd clean package
```

Run the application on Windows using the local launcher. It reads the backend-only `AGROAI_AI_SERVICE_KEY` from `ai-service/.env` into the Spring process environment without printing it, so Spring and FastAPI use the same secret:

```powershell
.\run-local.ps1
```

For other environments, configure `AGROAI_AI_SERVICE_KEY` in the Spring Boot and FastAPI process environments with the same secret. Do not expose it through a `VITE_*` variable or commit it.

The configured backend port may differ from the default Spring Boot port. Check the active application configuration.

## 4. AI Service Setup

Open another terminal:

```bash
cd ai-service
```

Create a virtual environment:

```bash
python -m venv .venv
```

Activate it on Windows:

```powershell
.venv\Scripts\Activate.ps1
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Start the FastAPI service using the actual application import path:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

If the application entry point differs, use the import path defined in the AI service.

## 5. Firebase Configuration

1. Create or select a Firebase project.
2. Enable Firebase Authentication providers required by the application.
3. Configure Cloud Firestore.
4. Configure the frontend Firebase environment.
5. Configure backend Firebase Admin credentials securely.
6. Deploy or test Firestore security rules.
7. Verify frontend authentication and backend identity mapping.

Never commit Firebase service-account keys or production secrets to Git.

---

# 🔑 Environment Configuration

Use the example environment files already present in the repository.

Typical frontend configuration may include:

```env
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_APP_ID=

VITE_API_BASE_URL=
```

Typical backend configuration may include:

```env
FIREBASE_PROJECT_ID=
GOOGLE_APPLICATION_CREDENTIALS=

AI_SERVICE_BASE_URL=
AI_SERVICE_KEY=
```

Typical AI service configuration may include:

```env
AI_SERVICE_KEY=
MODEL_DIRECTORY=models
```

These are illustrative variable names. The actual names must match the application's environment configuration and source code.

**Security rules:**

- Never publish private keys.
- Never commit `.env` files containing secrets.
- Use platform-managed secrets in deployment.
- Do not expose internal AI service credentials to the browser.

---

# 🧪 Testing & Quality Assurance

AgroAI uses multiple testing layers.

| Testing Layer | Purpose |
|---|---|
| Frontend Unit Tests | Validate frontend services and logic |
| Backend Unit Tests | Validate service and business logic |
| Backend Integration Tests | Validate API and component integration |
| AI Service Tests | Validate inference and failure handling |
| Firestore Emulator Tests | Validate database rules and workflows |
| End-to-End Tests | Validate complete user workflows |
| Production Build | Verify frontend compilation |

### Example Test Commands

Frontend:

```bash
cd frontend
npm test
npm run build
```

Backend:

```powershell
cd backend
.\mvnw.cmd test
```

AI service:

```bash
cd ai-service
pytest -v
```

Actual test scripts and commands should be checked against the current project configuration.

### Important Acceptance Scenarios

- A user can register and authenticate.
- A farm owner can register a farm and create fields.
- An owner can assign a farmer to a field.
- An assigned farmer can access that field.
- An unassigned farmer receives an authorization rejection.
- A farmer can submit valid telemetry.
- Invalid telemetry is rejected.
- AI processing produces results only when the model is available.
- Missing models result in a controlled failure.
- Historical assignment and payment records remain auditable.
- A farmer cannot access another farmer's private field data.

---

# 🚀 Deployment Architecture

The intended deployment architecture separates frontend hosting from backend and AI service hosting.

| Component | Deployment Target |
|---|---|
| React Frontend | Vercel |
| Spring Boot Backend | Java-compatible cloud host or VPS |
| FastAPI AI Service | Python-compatible cloud host or VPS |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| Image Storage | Configured cloud object storage |

### Deployment Flow

```text
User Browser
     |
     v
Vercel — React Frontend
     |
     +------> Firebase Authentication
     |
     v
Spring Boot Backend
     |
     +------> Cloud Firestore
     |
     +------> FastAPI AI Service
     |
     +------> Image Storage Provider
```

### Production Deployment Checklist

- [ ] Production Firebase project configured.
- [ ] Firestore security rules deployed and verified.
- [ ] Backend environment variables configured.
- [ ] Frontend production API URL configured.
- [ ] FastAPI service deployed.
- [ ] AI service credential configured securely.
- [ ] Model artifacts deployed and loaded successfully.
- [ ] Image storage provider configured.
- [ ] CORS configured for production domains.
- [ ] Authentication and authorization tested in production.
- [ ] Live telemetry submission verified.
- [ ] Live AI inference and persistence verified.
- [ ] Monitoring and error logging configured.

Docker is not mandatory for this architecture. Each service can be deployed independently using a compatible hosting environment.

---

# 📈 Current Implementation Status

The project has undergone implementation and testing across its major modules. The following is a high-level status summary based on the available development reports.

| Area | Reported Status |
|---|---|
| Authentication | Implemented |
| Farm Management | Implemented |
| Field Management | Implemented |
| Farmer Recruitment | Implemented |
| Assignment Management | Implemented |
| Agricultural Telemetry | Implemented |
| Tabular AI Models | Trained and integrated, as reported |
| AI Analysis Lifecycle | Implemented |
| Image Disease Analysis | Separate workflow; live model readiness must be verified |
| Irrigation Management | Implemented |
| Payment Ledger | Implemented |
| Review Management | Implemented |
| Activity & History | Implemented |
| Frontend UI | Implemented and undergoing workflow verification |
| Production Cloud Deployment | Not yet fully verified |

### Reported Automated Test Results

| Test Suite | Reported Result |
|---|---:|
| Backend Maven Tests | 256 passed |
| Frontend Unit Tests | 76 passed |
| Python AI Service Tests | 24 passed |
| Firestore Emulator Tests | Reported in earlier verification |
| Frontend Production Build | Passed in reported verification |

These results are development-agent-reported results, not an independent audit. Emulator tests and automated tests do not establish successful production cloud operation.

### Known Verification Limitations

- Live Firebase cloud verification requires valid project credentials.
- Production image storage requires a configured provider.
- The image disease model must be verified separately from tabular models.
- Production hosting and service-to-service communication require deployment verification.
- Derived dataset labels should not be treated as independently validated agricultural ground truth.

---

# 🔮 Future Enhancements

Potential future improvements include:

- IoT sensor integration for automated telemetry collection.
- Weather API integration.
- More extensive crop disease image datasets.
- Independent agronomic validation of model predictions.
- Model monitoring and retraining pipelines.
- Multilingual support for Bangla and English.
- Mobile application support.
- Advanced farm analytics and reporting.
- Notification and alert services.
- More advanced irrigation optimization.

These are proposed enhancements, not claims about currently implemented functionality.

---

# 🤝 Contributing

Contributions are welcome.

Suggested workflow:

1. Fork the repository.
2. Create a feature branch.
3. Follow the existing project architecture.
4. Preserve existing business rules and security policies.
5. Add or update automated tests.
6. Run relevant test suites.
7. Submit a pull request with a clear description.

Do not commit secrets, credentials, private datasets, or generated model files unless their inclusion is explicitly intended and permitted.

---

# 📄 License

Choose and add an appropriate open-source license before publicly distributing this project.

Until a license is added, the repository should not be assumed to grant general permission to reuse, distribute, or modify its code.

---

<p align="center">
  <strong>AgroAI — Smarter Farming Through Data & Artificial Intelligence 🌱</strong>
  <br/>
  <sub>Connecting agricultural operations, people, and intelligent decision support.</sub>
</p>
