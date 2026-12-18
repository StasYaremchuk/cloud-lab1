resource "google_pubsub_topic" "sensor_readings" {
  name = "sensor-readings"

  depends_on = [google_project_service.lab3_apis]
}


resource "google_service_account" "pubsub_push_sa" {
  account_id   = "pubsub-push-sa"
  display_name = "Pub/Sub push to process function"
}

resource "google_cloud_run_service_iam_member" "process_invoker" {
  location = var.region
  service  = google_cloudfunctions2_function.process.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.pubsub_push_sa.email}"
}

resource "google_pubsub_subscription" "process" {
  name  = "sensor-readings-process"
  topic = google_pubsub_topic.sensor_readings.id

  ack_deadline_seconds = 60

  push_config {
    push_endpoint = google_cloudfunctions2_function.process.service_config[0].uri
    oidc_token {
      service_account_email = google_service_account.pubsub_push_sa.email
    }
  }

  retry_policy {
    minimum_backoff = "10s"
    maximum_backoff = "300s"
  }

  depends_on = [google_cloud_run_service_iam_member.process_invoker]
}