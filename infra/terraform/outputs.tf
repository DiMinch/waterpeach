output "ecr_repository_url" {
  value = aws_ecr_repository.api.repository_url
}

output "ecr_repository_name" {
  value = aws_ecr_repository.api.name
}

output "ecr_image_uri" {
  value = "${aws_ecr_repository.api.repository_url}:${var.image_tag}"
}

output "runtime_secret_arn" {
  description = "Populate this secret with the six JSON fields described in infra/README.md. Terraform manages only the secret metadata."
  value       = aws_secretsmanager_secret.runtime.arn
}

output "ecs_service_arn" {
  value = try(aws_ecs_express_gateway_service.api[0].service_arn, null)
}

output "api_https_endpoint" {
  description = "AWS-managed HTTPS endpoint for the ECS Express Mode service. Null until enable_service=true."
  value       = try(aws_ecs_express_gateway_service.api[0].ingress_paths[0].endpoint, null)
}

output "aws_region" {
  value = var.aws_region
}
