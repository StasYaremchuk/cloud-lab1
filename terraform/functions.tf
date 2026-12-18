resource "google_project_service" "lab3_apis" {
  for_each = toset([
    "cloudfunctions.googleapis.com",
    "cloudbuild.googleapis.com",
    "pubsub.googleapis.com",
    "run.googleapis.com",
    "artifactregistry.googleapis.com",
  ])
  service            = each.key
  disable_on_destroy = false
}

variable "ingest_api_key" {
  description = "API key for the ingest endpoint"
  type        = string
  sensitive   = true
}

resource "google_storage_bucket" "functions_src" {
  name                        = "${var.project_id}-functions-src"
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = true
}

resource "google_service_account" "functions_build_sa" {
  account_id   = "functions-build-sa"
  display_name = "Builds Cloud Run functions"
}

resource "google_project_iam_member" "functions_build_role" {
  project = var.project_id
  role    = "roles/cloudbuild.builds.builder"
  member  = "serviceAccount:${google_service_account.functions_build_sa.email}"
}

resource "google_service_account" "functions_sa" {
  account_id   = "functions-sa"
  display_name = "Lab 3 functions"
}

resource "google_project_iam_member" "functions_pubsub_publisher" {
  project = var.project_id
  role    = "roles/pubsub.publisher"
  member  = "serviceAccount:${google_service_account.functions_sa.email}"
}

data "archive_file" "ingest_zip" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/ingest"
  output_path = "${path.module}/build/ingest.zip"
  excludes    = ["node_modules"]
}

resource "google_storage_bucket_object" "ingest_zip" {
  name   = "ingest-${data.archive_file.ingest_zip.output_md5}.zip"
  bucket = google_storage_bucket.functions_src.name
  source = data.archive_file.ingest_zip.output_path
}

resource "google_cloudfunctions2_function" "ingest" {
  name     = "sensor-ingest"
  location = var.region

  build_config {
    runtime         = "nodejs24"
    entry_point     = "ingest"
    service_account = google_service_account.functions_build_sa.id
    source {
      storage_source {
        bucket = google_storage_bucket.functions_src.name
        object = google_storage_bucket_object.ingest_zip.name
      }
    }
  }

  service_config {
    max_instance_count               = 3
    max_instance_request_concurrency = 50
    available_memory                 = "512Mi"
    available_cpu                    = "1"
    timeout_seconds                  = 30
    service_account_email            = google_service_account.functions_sa.email
    environment_variables = {
      TOPIC_NAME = google_pubsub_topic.sensor_readings.name
      API_KEY    = var.ingest_api_key
    }
  }

  depends_on = [
    google_project_service.lab3_apis,
    google_project_iam_member.functions_build_role,
    google_project_iam_member.functions_pubsub_publisher,
  ]
}

resource "google_cloud_run_service_iam_member" "ingest_public" {
  location = var.region
  service  = google_cloudfunctions2_function.ingest.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

output "ingest_url" {
  description = "Public URL of the ingest function"
  value       = google_cloudfunctions2_function.ingest.service_config[0].uri
}

resource "google_sql_database" "sensors" {
  name     = "sensorsdb"
  instance = google_sql_database_instance.db.name
}

data "archive_file" "process_zip" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/process"
  output_path = "${path.module}/build/process.zip"
  excludes    = ["node_modules"]
}

resource "google_storage_bucket_object" "process_zip" {
  name   = "process-${data.archive_file.process_zip.output_md5}.zip"
  bucket = google_storage_bucket.functions_src.name
  source = data.archive_file.process_zip.output_path
}

resource "google_cloudfunctions2_function" "process" {
  name     = "sensor-process"
  location = var.region

  build_config {
    runtime         = "nodejs24"
    entry_point     = "process"
    service_account = google_service_account.functions_build_sa.id
    source {
      storage_source {
        bucket = google_storage_bucket.functions_src.name
        object = google_storage_bucket_object.process_zip.name
      }
    }
  }

  service_config {
    max_instance_count               = 3
    max_instance_request_concurrency = 10
    available_memory                 = "512Mi"
    available_cpu                    = "1"
    timeout_seconds                  = 30
    service_account_email            = google_service_account.functions_sa.email

    vpc_connector                 = google_vpc_access_connector.connector.id
    vpc_connector_egress_settings = "PRIVATE_RANGES_ONLY"

    environment_variables = {
      DATABASE_URL = "postgres://appuser:${var.db_password}@${google_sql_database_instance.db.private_ip_address}:5432/${google_sql_database.sensors.name}"
    }
  }

  depends_on = [
    google_project_service.lab3_apis,
    google_project_iam_member.functions_build_role,
  ]
}


data "archive_file" "history_zip" {
  type        = "zip"
  source_dir  = "${path.module}/../functions/history"
  output_path = "${path.module}/build/history.zip"
  excludes    = ["node_modules"]
}

resource "google_storage_bucket_object" "history_zip" {
  name   = "history-${data.archive_file.history_zip.output_md5}.zip"
  bucket = google_storage_bucket.functions_src.name
  source = data.archive_file.history_zip.output_path
}

resource "google_cloudfunctions2_function" "history" {
  name     = "sensor-history"
  location = var.region

  build_config {
    runtime         = "nodejs24"
    entry_point     = "history"
    service_account = google_service_account.functions_build_sa.id
    source {
      storage_source {
        bucket = google_storage_bucket.functions_src.name
        object = google_storage_bucket_object.history_zip.name
      }
    }
  }

  service_config {
    max_instance_count               = 2
    max_instance_request_concurrency = 10
    available_memory                 = "512Mi"
    available_cpu                    = "1"
    timeout_seconds                  = 30
    service_account_email            = google_service_account.functions_sa.email

    vpc_connector                 = google_vpc_access_connector.connector.id
    vpc_connector_egress_settings = "PRIVATE_RANGES_ONLY"

    environment_variables = {
      DATABASE_URL = "postgres://appuser:${var.db_password}@${google_sql_database_instance.db.private_ip_address}:5432/${google_sql_database.sensors.name}"
      API_KEY      = var.ingest_api_key
    }
  }

  depends_on = [
    google_project_service.lab3_apis,
    google_project_iam_member.functions_build_role,
  ]
}

resource "google_cloud_run_service_iam_member" "history_public" {
  location = var.region
  service  = google_cloudfunctions2_function.history.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

output "history_url" {
  description = "Public URL of the history function"
  value       = google_cloudfunctions2_function.history.service_config[0].uri
}