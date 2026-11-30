output "ecr_repository_url" {
  value = aws_ecr_repository.api.repository_url
}

output "ecs_cluster_name" {
  value = aws_ecs_cluster.main.name
}

output "task_definition_family" {
  value = aws_ecs_task_definition.api.family
}

output "ecr_repository_name" {
  value = aws_ecr_repository.api.name
}

output "ecs_service_name" {
  value = aws_ecs_service.api.name
}

output "alb_dns_name" {
  value = aws_lb.api.dns_name
}

output "nat_gateway_eip" {
  description = "Allowlist this address in Supabase network restrictions when NAT is enabled."
  value       = try(aws_eip.nat[0].public_ip, null)
}

output "aws_region" {
  value = var.aws_region
}
