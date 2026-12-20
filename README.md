# Blanket Run — Winter Hacks 2026

**Warmth Starts With You.**

Blanket Run is an AWS-powered winter donation coordination platform connecting donors, shelters, and volunteers. It helps coordinate winter essentials such as blankets, jackets, and sweaters through a structured donation, claiming, pickup, and delivery workflow.

Our goal is to reduce duplicate claims, improve donation visibility, and make winter relief coordination more organized.

---

## Project Structure

```text
blanket-run/
├── frontend/
│   ├── index.html
│   ├── style.css
│   ├── script.js
│   ├── pages/
│   │   ├── donate.html
│   │   ├── shelters.html
│   │   ├── volunteer.html
│   │   └── dashboard.html
│   └── assets/
│       ├── hero-warmth.jpg
│       ├── community-donation.jpg
│       └── shelter-delivery.jpg
├── backend/
│   └── AWS Lambda backend deployed in AWS
└── README.md
```

## Technology Stack

### Frontend
- HTML5 — semantic page structure.
- CSS3 — responsive layouts and styling.
- Vanilla JavaScript (ES6+) — application logic and AWS API integration.
- HTML5 Canvas — interactive dashboard charts.
- Lucide Icons and Google Fonts.

### AWS Backend
- **Amazon API Gateway (HTTP API)** — exposes backend REST endpoints.
- **AWS Lambda (Python 3.12)** — handles donation creation, retrieval, claiming, and status updates.
- **Amazon DynamoDB** — stores donation records persistently.

**AWS Region:** Asia Pacific (Mumbai) — `ap-south-1`

## Application Features

### 1. Home Page
- Introduction to the Blanket Run platform.
- Navigation for donors, shelters, and volunteers.
- Calls to action for donating and volunteering.
- Winter relief information and visual sections.

### 2. Donation Portal
- Donation form with input validation.
- Donor name and contact information.
- Item category, quantity, and pickup location.
- Optional shelter destination and donation description.
- Submissions are stored in Amazon DynamoDB through the AWS backend.

### 3. Shelter Requests
- Shelter request cards with urgency indicators.
- Progress bars and filtering options.
- Sample shelter request data for demonstrating shelter needs.

**Current limitation:** Shelter requests are maintained locally in the frontend. A separate AWS shelter-request API has not yet been deployed.

### 4. Volunteer Portal
- Volunteer identity entry.
- Available, Claimed, Delivered, and All donation filters.
- Claim donation workflow.
- Mark Picked Up and Mark Delivered actions.
- Backend validation to prevent unauthorized status changes.
- Protection against multiple volunteers claiming the same donation.

### 5. Donation & Impact Dashboard
- Total, available, claimed, and delivered donation metrics.
- Donation search and filtering.
- Card and table views.
- Donation category and status charts.
- Volunteer and donation impact metrics.

**Data transparency:** Donation records and donation-derived metrics are calculated from live AWS records. Shelter-related request and fulfillment information and the recent activity feed currently use sample/local data.

---

## AWS Architecture

The application uses the following architecture:

```text
Donor / Volunteer
       |
       v
HTML, CSS & JavaScript Frontend
       |
       v
Amazon API Gateway (HTTP API)
       |
       v
AWS Lambda Functions
       |
       v
Amazon DynamoDB
```

### Deployed AWS Components

- API Gateway HTTP API: `blanket-run-api`
- Region: `ap-south-1`
- DynamoDB table: `Donations`
- Partition key: `donationId`

### API Base URL

```text
https://mn731f7hn3.execute-api.ap-south-1.amazonaws.com
```

### API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/donations` | Retrieve donation records |
| POST | `/donations` | Create a donation |
| POST | `/donations/claim` | Claim an available donation |
| PATCH | `/donations/status` | Update pickup and delivery status |

### Backend Lambda Functions

| Lambda Function | Responsibility |
|---|---|
| `addDonation` | Validates and stores new donations |
| `list_donations` | Retrieves donation records from DynamoDB |
| `claim_donation` | Claims an available donation |
| `update_delivery` | Updates donation pickup and delivery status |

---

## Important Backend Logic

### 1. Donation Creation
- Validates required donor and donation details.
- Checks that quantity is positive.
- Generates a unique donation ID.
- Stores the donation in DynamoDB.
- Sets the initial status to `AVAILABLE`.

### 2. Conflict-Free Donation Claiming

The claim operation uses a DynamoDB conditional update.

A donation can only be claimed when its current status is `AVAILABLE`.

If another volunteer has already claimed it, the backend returns:

```text
HTTP 409 Conflict
```

This prevents two volunteers from successfully claiming the same donation.

### 3. Delivery Status Lifecycle

The supported status sequence is:

```text
AVAILABLE
    |
    v
CLAIMED
    |
    v
PICKED_UP
    |
    v
DELIVERED
```

The backend validates the expected previous status and checks that the volunteer making the update is the volunteer who claimed the donation.

This prevents unauthorized or out-of-order status updates.

---

## Example API Requests

### Create a Donation

`POST /donations`

```json
{
  "donorName": "Demo Donor",
  "itemName": "Winter Blankets",
  "quantity": 5,
  "location": "Hyderabad",
  "category": "Blankets",
  "contact": "demo@example.com",
  "description": "Warm blankets for people in need",
  "destinationShelter": "Hyderabad Shelter"
}
```

### Claim a Donation

`POST /donations/claim`

```json
{
  "donationId": "DYNAMODB_DONATION_ID",
  "volunteerName": "Volunteer Name"
}
```

### Update Donation Status

`PATCH /donations/status`

```json
{
  "donationId": "DYNAMODB_DONATION_ID",
  "status": "PICKED_UP",
  "volunteerName": "Volunteer Name"
}
```

For the final delivery update, send:

```json
{
  "donationId": "DYNAMODB_DONATION_ID",
  "status": "DELIVERED",
  "volunteerName": "Volunteer Name"
}
```

---

## Running the Project Locally

### Prerequisites
- Python 3
- A modern web browser
- Internet connection to access the deployed AWS API

### Steps

Clone the repository:

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
```

Navigate to the frontend directory:

```bash
cd blanket-run/frontend
```

Start the local HTTP server:

```bash
python -m http.server 8000
```

Open the application:

```text
http://localhost:8000
```

The frontend communicates with the deployed AWS API Gateway endpoint configured in `frontend/script.js`.

---

## Testing the Application

The main donation lifecycle has been tested through the frontend and deployed AWS backend:

1. Create a donation.
2. Verify that it appears in the donation dashboard.
3. Claim the donation as a volunteer.
4. Update its status to `PICKED_UP`.
5. Update its status to `DELIVERED`.
6. Verify the updated status through the donation API.

The duplicate-claim protection and status transition validations are implemented in the backend.

---

## Future Improvements

- Deploy a dedicated shelter request API.
- Store volunteer profiles and activity history in AWS.
- Add real-time shelter inventory synchronization.
- Introduce location-based donation and shelter matching.
- Add notifications for volunteers and shelters.

---

## Security Notes

- No AWS access keys, secret keys, or credentials should be committed to the repository.
- Backend operations are handled through AWS Lambda and API Gateway.
- DynamoDB conditional updates protect the donation claiming workflow.

---

## Hackathon

**Winter Hacks 2026 — Community Relief Track**

Built to make winter donation coordination more organized, transparent, and accessible.

**Blanket Run — Warmth Starts With You.**